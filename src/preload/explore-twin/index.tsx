import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { MESSAGING_ATHENA, type MessagingSnapshot } from '../../shared/messaging'
import type { AssistantSkill, AthenaProfile } from '../../shared/athena-profile'
import type { KnowledgeFolder } from '../../shared/knowledge-library'
import { AssistantMemorySettings, AssistantSettings, type ProfileRequest } from '../messaging/assistant-settings'
import { iconMask, navigationAppIcon } from '../home-apps'
import person from '../explore-assets/account-user.svg?inline'
import brain from '../explore-assets/memory.svg?inline'
import { Badge } from './badge'
import { knowledgeSummary, memorySummary, previewMemory, skillSummary, type MemoryPreview } from './summary'

export type TwinSource = {
  request: ProfileRequest
  getSnapshot(): Pick<MessagingSnapshot, 'accountId' | 'assistant' | 'assistantAccountSync' | 'directory'> | undefined
  subscribe(listener: () => void): () => void
}
type Section = 'profile' | 'memory' | 'capabilities'
const icons = { profile: iconMask(person), memory: iconMask(brain), capabilities: navigationAppIcon('knowledge') }

function Twin({ doc, source, accountId, en, dark }: {
  doc: Document; source: TwinSource; accountId: string; en: boolean; dark: boolean
}) {
  const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot)
  const current = snapshot?.accountId === accountId ? snapshot : undefined
  const sync = current?.assistantAccountSync
  const { request } = source
  const [profile, setProfile] = useState<AthenaProfile | null>()
  const [memory, setMemory] = useState<MemoryPreview | null>()
  const [skills, setSkills] = useState<AssistantSkill[] | null>()
  const [folders, setFolders] = useState<KnowledgeFolder[] | null>()
  const [editor, setEditor] = useState<Section>()
  const [revision, setRevision] = useState(0)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const text = (zh: string, english: string) => en ? english : zh

  useEffect(() => {
    if (editor) return
    let active = true
    const target = { accountId, assistantId: MESSAGING_ATHENA }
    // Read only this account's primary assistant. Slow or failed resources never block its badge.
    void request({ action: 'athena-profile', ...target }).then(next => {
      if (!active) return
      setProfile(next)
      if (next.knowledgeFolderId) {
        void request({ action: 'athena-knowledge-folders', accountId }).catch(() => null).then(value => {
          if (active) setFolders(value)
        })
      }
      if (next.skillIds?.length) {
        void request({ action: 'athena-skills', accountId }).catch(() => null).then(value => {
          if (active) setSkills(value)
        })
      }
    }, () => { if (active) setProfile(null) })
    void request({ action: 'athena-memory', ...target, command: { type: 'document-read' } })
      .then(previewMemory).catch(() => null).then(value => { if (active) setMemory(value) })
    return () => { active = false }
  }, [accountId, request, revision, editor, sync?.revision, current?.assistant?.name, current?.assistant?.character])

  function dismiss() {
    if (editor === 'memory') setMemory(undefined)
    setEditor(undefined)
    doc.defaultView!.requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }))
  }
  if (profile === undefined) return <p className="odyssey-twin-status" role="status">{text('正在读取分身…', 'Loading your twin…')}</p>
  if (!profile) return <div className="odyssey-twin-status" role="status">
    {text('暂时无法读取主智能体。', 'Your primary agent is unavailable.')}
    <button type="button" className="odyssey-twin-action" onClick={() => { setProfile(undefined); setRevision(value => value + 1) }}>
      {text('重试', 'Retry')}
    </button>
  </div>

  const cloudAvailable = !!current?.directory?.cloudKnowledge
  const persona = profile.persona.replace(/\s+/gu, ' ').trim() ||
    text('可以写下分身的工作方式，比如「先给结论，再列依据」。', 'Describe how to help you, such as “Lead with the answer, then give the evidence.”')
  const count = memory?.count ? text(memory.count + ' 条', memory.count === 1 ? '1 memory' : memory.count + ' memories') : ''
  const rows = [
    { section: 'profile', heading: text('角色设定', 'Role'), action: text('编辑设定', 'Edit role'), lines: [persona] },
    { section: 'memory', heading: text('长期记忆', 'Long-term memory'), action: text('管理记忆', 'Manage memory'),
      lines: memorySummary(memory, en).split('\n') },
    { section: 'capabilities', heading: text('知识与技能', 'Knowledge & skills'), action: text('调整能力', 'Edit capabilities'),
      lines: [knowledgeSummary(profile, folders, cloudAvailable, en), skillSummary(profile, skills, en)] }
  ] as const
  const shared = { accountId, assistantId: MESSAGING_ATHENA, request, accountSync: sync }
  return <>
    <Badge profile={profile} memory={memory} en={en} />
    <div className="odyssey-twin-info">
      {rows.map(({ section, heading, action, lines }) => <section key={section} data-twin-section={section}>
        <i aria-hidden="true" style={{ maskImage: icons[section] }} />
        <h3>{heading}{section === 'memory' && count && <small>{count}</small>}</h3>
        <button type="button" className="odyssey-twin-action" aria-haspopup="dialog" onClick={event => {
          trigger.current = event.currentTarget
          setEditor(section)
        }}>{action}</button>
        <div className="odyssey-twin-summary">
          {lines.map((line, index) => <p key={index} title={line}>{line}</p>)}
        </div>
      </section>)}
    </div>
    {editor && createPortal(<div className="im-workspace odyssey-twin-editor" data-dark={dark}>
      {editor === 'memory'
        ? <AssistantMemorySettings {...shared} back={dismiss} backLabel={text('返回分身', 'Back to twin')} />
        : <AssistantSettings {...shared} section={editor} primaryAssistantName={profile.name}
            cloudKnowledgeAvailable={cloudAvailable} skillCatalog={current?.directory?.assistantSkillCatalog}
            dismiss={dismiss} saved={dismiss} />}
    </div>, doc.body)}
  </>
}

export function createExploreTwin(panel: HTMLElement, source?: TwinSource) {
  const doc = panel.ownerDocument
  const win = doc.defaultView!
  let root: Root | undefined
  panel.dataset.uiPreserve = ''
  const dispose = () => {
    root?.unmount()
    root = undefined
  }
  return {
    sync(visible: boolean, accountId: string | null | undefined, en: boolean, dark: boolean) {
      if (!visible) return dispose()
      root ??= createRoot(panel)
      if (!accountId) {
        root.render(<div className="odyssey-twin-status">
          {en ? 'Sign in to see your primary agent, memories and skills.' : '登录后查看你的主智能体、长期记忆和技能。'}
          <button className="odyssey-twin-action" type="button"
            onClick={() => win.dispatchEvent(new win.CustomEvent('sherlock:account-open'))}>{en ? 'Sign in' : '登录'}</button>
        </div>)
      } else if (!source) {
        root.render(<p className="odyssey-twin-status" role="status">{en ? 'Your primary agent is unavailable.' : '主智能体暂不可用。'}</p>)
      } else {
        root.render(<Twin key={accountId} doc={doc} source={source} accountId={accountId} en={en} dark={dark} />)
      }
    },
    dispose
  }
}
