import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { MESSAGING_ATHENA, type AssistantMemoryDocument, type MessagingRequest, type MessagingSnapshot, type TwinSummary } from '../../shared/messaging'
import type { AssistantSkill, AthenaProfile } from '../../shared/athena-profile'
import type { KnowledgeFolder } from '../../shared/knowledge-library'
import { AssistantMemorySettings, AssistantSettings, type ProfileRequest } from '../messaging/assistant-settings'
import { iconMask, navigationAppIcon } from '../home-apps'
import person from '../explore-assets/account-user.svg?inline'
import brain from '../explore-assets/memory.svg?inline'
import { Badge } from './badge'
import { knowledgeSummary, memorySummary, previewMemory, skillSummary } from './summary'

export type TwinSource = {
  request: ProfileRequest & ((command: MessagingRequest<'athena-twin-summary'>) => Promise<TwinSummary | null>)
  getSnapshot(): Pick<MessagingSnapshot, 'accountId' | 'assistant' | 'assistantAccountSync' | 'twinSummaryRevision' | 'directory'> | undefined
  subscribe(listener: () => void): () => void
}
type Section = 'profile' | 'memory' | 'capabilities'
const icons = { profile: iconMask(person), memory: iconMask(brain), capabilities: navigationAppIcon('knowledge') }

// Keep the revision separate from the preview. Disabling memory can leave the
// underlying document unchanged, but its previous summary must disappear.
function memorySnapshot(document: AssistantMemoryDocument) {
  const preview = previewMemory(document)
  return preview && { preview, version: document.enabled ? document.hash : null }
}

function Twin({ doc, source, accountId, en, dark }: {
  doc: Document; source: TwinSource; accountId: string; en: boolean; dark: boolean
}) {
  const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot)
  const current = snapshot?.accountId === accountId ? snapshot : undefined
  const sync = current?.assistantAccountSync
  const { request } = source
  const [profile, setProfile] = useState<AthenaProfile | null>()
  const [memoryData, setMemoryData] = useState<ReturnType<typeof memorySnapshot>>()
  const memory = memoryData && memoryData.preview
  const [skills, setSkills] = useState<AssistantSkill[] | null>()
  const [folders, setFolders] = useState<KnowledgeFolder[] | null>()
  const [report, setReport] = useState<{ en: boolean; value: TwinSummary | null; memoryVersion?: string | null }>()
  const summary = report?.en === en ? report.value : undefined
  const [editor, setEditor] = useState<Section>()
  const [revision, setRevision] = useState(0)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const text = (zh: string, english: string) => en ? english : zh
  const refresh = () => setRevision(value => value + 1)

  useEffect(() => {
    // Opening or dismissing an editor must not interrupt a pending summary.
    // Keep the current text until its replacement (or a real failure) arrives.
    let active = true
    const target = { accountId, assistantId: MESSAGING_ATHENA }
    // Read only this account's primary assistant. Slow or failed resources never block its badge.
    const readProfile = request({ action: 'athena-profile', ...target })
    const readMemory = request({ action: 'athena-memory', ...target, command: { type: 'document-read' } })
      .then(memorySnapshot).catch(() => null)
    void readMemory.then(value => { if (active) setMemoryData(value) })
    void readProfile.then(next => {
      if (!active) return
      setProfile(next)
      // Local facts are immediately usable, including when the model is offline.
      const readSummary = request({ action: 'athena-twin-summary', accountId, locale: en ? 'en' : 'zh' })
        .catch(() => null)
      void Promise.all([readSummary, readMemory]).then(([value, sourceMemory]) => {
        if (active) setReport({ en, value, memoryVersion: sourceMemory?.version })
      })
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
    return () => { active = false }
  }, [accountId, request, revision, en, sync?.revision, current?.twinSummaryRevision,
    current?.directory?.cloudKnowledge, current?.assistant?.name, current?.assistant?.character, JSON.stringify(current?.assistant?.appearance)])

  function dismiss() {
    setEditor(undefined)
    doc.defaultView!.requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }))
  }
  if (profile === undefined) return <p className="odyssey-twin-status" role="status">{text('正在读取分身…', 'Loading your twin…')}</p>
  if (!profile) return <div className="odyssey-twin-status" role="status">
    {text('暂时无法读取主智能体。', 'Your primary agent is unavailable.')}
    <button type="button" className="odyssey-twin-action" onClick={() => { setProfile(undefined); refresh() }}>
      {text('重试', 'Retry')}
    </button>
  </div>

  const cloudAvailable = !!current?.directory?.cloudKnowledge
  const persona = profile.persona.replace(/\s+/gu, ' ').trim() ||
    text('可以写下分身的工作方式，比如「先给结论，再列依据」。', 'Describe how to help you, such as “Lead with the answer, then give the evidence.”')
  const count = memory?.count ? text(memory.count + ' 条', memory.count === 1 ? '1 memory' : memory.count + ' memories') : ''
  const updated = summary ? text('AI 总结 · ', 'AI summary · ') + new Date(summary.updatedAt).toLocaleString(en ? 'en' : 'zh-CN',
    { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : undefined
  const memoryMatches = memoryData?.version === report?.memoryVersion
  const pending = summary === undefined || (!!memory && !memoryMatches)
  const localStatus = pending
    ? text('正在更新 AI 总结…', 'Updating AI summary…')
    : text('AI 总结暂不可用，当前显示本机信息。', 'AI summary unavailable. Showing local details.')
  const knowledge = knowledgeSummary(profile, folders, cloudAvailable, en)
  const capabilities = skillSummary(profile, skills, en)
  const knowledgeUnavailable = profile.cloudKnowledge ? !cloudAvailable :
    profile.knowledgeFolderId && folders !== undefined && !folders?.some(folder => folder.id === profile.knowledgeFolderId)
  const rows = [
    { section: 'profile', heading: text('角色设定', 'Role'), action: text('编辑设定', 'Edit role'),
      generated: summary?.profile, fallback: [persona] },
    { section: 'memory', heading: text('长期记忆', 'Long-term memory'), action: text('管理记忆', 'Manage memory'),
      generated: memory && memoryMatches ? summary?.memory : undefined, fallback: memorySummary(memory, en).split('\n') },
    { section: 'capabilities', heading: text('知识与技能', 'Knowledge & skills'), action: text('调整能力', 'Edit capabilities'),
      generated: summary?.capabilities, fallback: [knowledge, capabilities] }
  ] as const
  const shared = { accountId, assistantId: MESSAGING_ATHENA, request, accountSync: sync }
  return <>
    <Badge accountId={accountId} profile={profile} memory={memory} en={en} />
    <div className="odyssey-twin-info">
      {rows.map(({ section, heading, action, generated, fallback }) => <section key={section} data-twin-section={section}>
        <i aria-hidden="true" style={{ maskImage: icons[section] }} />
        <h3>{heading}{section === 'memory' && count && <small>{count}</small>}</h3>
        <button type="button" className="odyssey-twin-action" aria-haspopup="dialog" onClick={event => {
          trigger.current = event.currentTarget
          setEditor(section)
        }}>{action}</button>
        <div className="odyssey-twin-summary" aria-busy={!generated && pending}
          data-summary-source={generated ? 'model' : 'local'} aria-description={generated ? updated : localStatus}>
          {generated ? <>
            <p title={[generated, section === 'capabilities' && fallback.join(' · '), updated].filter(Boolean).join('\n')}>{generated}</p>
            {section === 'capabilities' && knowledgeUnavailable && <p title={knowledge}>{knowledge}</p>}
          </> : fallback.map((line, index) => <p key={index} title={line + '\n' + localStatus}>{line}</p>)}
        </div>
      </section>)}
    </div>
    {editor && createPortal(<div className="im-workspace odyssey-twin-editor" data-dark={dark}>
      {editor === 'memory'
        ? <AssistantMemorySettings {...shared} back={dismiss} backLabel={text('返回分身', 'Back to twin')}
            onSaved={document => {
              setMemoryData(memorySnapshot(document))
              refresh()
            }} />
        : <AssistantSettings {...shared} section={editor} primaryAssistantName={profile.name}
            cloudKnowledgeAvailable={cloudAvailable} skillCatalog={current?.directory?.assistantSkillCatalog}
            dismiss={dismiss} saved={() => { refresh(); dismiss() }} />}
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
