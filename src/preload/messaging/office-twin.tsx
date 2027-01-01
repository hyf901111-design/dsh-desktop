import React, { useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { isMessagingAssistant, MESSAGING_ATHENA } from '../../shared/messaging'
import type { OfficeControls, OfficeSettings } from '../app-factory/digital-office'
import { mountOfficeComposer } from './office-composer'
import type { TwinSource } from '../explore-twin'
import { AssistantSettings } from './assistant-settings'
import { MessagingIcon } from './icons'
import { DigitalAvatar } from './digital-avatar'

// A studio prop can ask the trusted client to open the editor. The office
// document never sees the profile, its permissions, or the settings bridge.
type OpenSubagent = (id?: string) => void
function OfficeTwin({ doc, source, accountId, dark, current, saved, voice, editor }: {
  doc: Document; source: TwinSource; accountId: string; dark: boolean; current: () => boolean; saved: (createdId?: string) => void
  voice: HTMLElement; editor: React.Ref<OpenSubagent>
}) {
  const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot)
  const trigger = useRef<HTMLButtonElement>(null)
  const [editing, setEditing] = useState<{ id?: string }>()
  const authorized = current() && snapshot?.accountId === accountId && !!snapshot.assistant
  useEffect(() => { if (!authorized) setEditing(undefined) }, [authorized])
  useImperativeHandle(editor, () => (id?: string) => {
    if (!current() || source.getSnapshot()?.accountId !== accountId) return
    if (id !== undefined && (!isMessagingAssistant(id) || id === MESSAGING_ATHENA)) return
    setEditing(previous => previous ?? { id })
  }, [current, source, accountId])
  if (!authorized || !snapshot?.assistant) return null
  const primary = editing?.id === MESSAGING_ATHENA
  const person = { id: accountId, ...snapshot.assistant }
  function dismiss() {
    setEditing(undefined)
    doc.defaultView?.requestAnimationFrame(() => {
      if (!current() || doc.activeElement !== doc.body) return
      const target = primary ? trigger.current : doc.querySelector<HTMLIFrameElement>('iframe[data-digital-office=scene]')
      target?.focus({ preventScroll: true })
    })
  }
  return <>
    <button ref={trigger} type="button" className="im-office-twin" data-dark={dark}
      aria-label="智能体设置" title="智能体设置" aria-haspopup="dialog" aria-expanded={primary}
      onClick={() => { if (current() && source.getSnapshot()?.accountId === accountId) setEditing({ id: MESSAGING_ATHENA }) }}>
      <DigitalAvatar person={person} />
      <span aria-hidden="true"><MessagingIcon name="settings" /></span>
    </button>
    {editing && createPortal(<div className="im-workspace im-office-editor" data-dark={dark}>
      <AssistantSettings key={editing.id ?? 'create'} accountId={accountId} assistantId={editing.id} request={source.request}
        readAloud={primary && <span className="im-twin-read-aloud" ref={slot => { if (slot) slot.append(voice) }} />}
        accountSync={snapshot.assistantAccountSync} primaryAssistantName={person.name}
        cloudKnowledgeAvailable={!!snapshot.directory?.cloudKnowledge}
        skillCatalog={snapshot.directory?.assistantSkillCatalog} dismiss={dismiss} saved={created => { dismiss(); saved(created?.id) }} />
    </div>, doc.body)}
  </>
}

export function officeTwin(source: TwinSource, direct?: OfficeControls['direct']): OfficeControls {
  const mountSettings: OfficeSettings = (topbar, accountId, current, dark, saved, voice) => {
    const mount = topbar.ownerDocument.createElement('div')
    mount.style.display = 'contents'
    topbar.append(mount)
    const editor = React.createRef<OpenSubagent>()
    const root = createRoot(mount)
    const theme = (dark: boolean) => root.render(<OfficeTwin doc={mount.ownerDocument}
      current={current} saved={saved} source={source} accountId={accountId} dark={dark} voice={voice} editor={editor} />)
    theme(dark)
    return {
      theme,
      editSubagent(id) { editor.current?.(id) },
      createSubagent() { editor.current?.() },
      dispose() {
        root.unmount()
        mount.remove()
      },
    }
  }
  return { mount: mountSettings, composer: mountOfficeComposer, direct }
}
