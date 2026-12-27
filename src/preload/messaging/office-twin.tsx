import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { MESSAGING_ATHENA } from '../../shared/messaging'
import type { OfficeControls, OfficeSettings } from '../app-factory/digital-office'
import { mountOfficeComposer } from './office-composer'
import type { TwinSource } from '../explore-twin'
import { AssistantSettings } from './assistant-settings'
import { MessagingIcon } from './icons'
import { DigitalAvatar } from './digital-avatar'

// The button and the editor both live in the trusted client. The office
// document never sees the profile, its permissions, or the settings bridge.
function OfficeTwin({ doc, source, accountId, dark, current, saved, voice }: {
  doc: Document; source: TwinSource; accountId: string; dark: boolean; current: () => boolean; saved: () => void
  voice: HTMLElement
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
      aria-label="智能体设置" title="智能体设置" aria-haspopup="dialog" aria-expanded={editing}
      onClick={() => { if (current() && source.getSnapshot()?.accountId === accountId) setEditing(true) }}>
      <DigitalAvatar person={person} />
      <span aria-hidden="true"><MessagingIcon name="settings" /></span>
    </button>
    {editing && createPortal(<div className="im-workspace im-office-editor" data-dark={dark}>
      <AssistantSettings accountId={accountId} assistantId={MESSAGING_ATHENA} request={source.request}
        readAloud={<span className="im-twin-read-aloud" ref={slot => { if (slot) slot.append(voice) }} />}
        accountSync={snapshot.assistantAccountSync} primaryAssistantName={person.name}
        cloudKnowledgeAvailable={!!snapshot.directory?.cloudKnowledge}
        skillCatalog={snapshot.directory?.assistantSkillCatalog} dismiss={dismiss} saved={() => { dismiss(); saved() }} />
    </div>, doc.body)}
  </>
}

export function officeTwin(source: TwinSource, direct?: OfficeControls['direct']): OfficeControls {
  const mountSettings: OfficeSettings = (topbar, accountId, current, dark, saved, voice) => {
    const mount = topbar.ownerDocument.createElement('div')
    mount.style.display = 'contents'
    topbar.append(mount)
    const root = createRoot(mount)
    const theme = (dark: boolean) => root.render(<OfficeTwin doc={mount.ownerDocument}
      current={current} saved={saved} source={source} accountId={accountId} dark={dark} voice={voice} />)
    theme(dark)
    return {
      theme,
      dispose() {
        root.unmount()
        mount.remove()
      },
    }
  }
  return { mount: mountSettings, composer: mountOfficeComposer, direct }
}
