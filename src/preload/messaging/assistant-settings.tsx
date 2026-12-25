import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { deepSeekFlash } from '../../../packages/dsh-research-task-runtime/deepseek-flash.js'
import { defaultAthenaModel, type AthenaModel } from '../../../packages/dsh-research-task-runtime/athena-model.js'
import { ATHENA_CHARACTERS, ATHENA_GROUP_MEMORY_LIMIT, ATHENA_NAME_LIMIT, ATHENA_PERSONA_LIMIT, DEFAULT_ATHENA_PROFILE, assistantGroupPermissions, athenaCharacter, type AthenaGroupPermissions, type AthenaProfile } from '../../shared/athena-profile'
import type { MessagingDirectory, AssistantMemoryCommand, AssistantMemoryDocument, MessagingConversation, MessagingRequest, MessagingResult, MessagingSnapshot } from '../../shared/messaging'
import { MESSAGING_ATHENA } from '../../shared/messaging'
import { cloudKnowledgeDisplayName } from '../../shared/cloud-knowledge'
import { assistantBrief, assistantPersona, assistantPlanDraft, type AssistantBrief, type AssistantPlan } from '../../shared/assistant-plan'
import { PlanPreview, SimpleBrief, SkillSyncNote } from './assistant-simple'
import { FigureEditor, FigurePreview } from './figure-editor'
import { Avatar, IconButton, Modal } from './components'
import { MessagingIcon } from './icons'

type ProfileAction = 'athena-skills' | 'athena-profile' | 'save-athena-profile' | 'athena-models' | 'athena-knowledge-folders' | 'athena-memory' | 'create-assistant' | 'plan-assistant'
export type ProfileRequest = <Action extends ProfileAction>(command: MessagingRequest<Action>) => Promise<MessagingResult<Action>>

const avatarsPerPage = 12
const groupPermissionFields: [keyof AthenaGroupPermissions, string][] = [
  ['readFiles', '读取文件和文件夹'],
  ['device', '操作电脑和应用'],
  ['screenshot', '截图并私聊预览'],
  ['share', '确认后分享结果到群']
]
const avatarPages = Array.from({ length: Math.ceil(ATHENA_CHARACTERS.length / avatarsPerPage) }, (_, page) =>
  ATHENA_CHARACTERS.slice(page * avatarsPerPage, (page + 1) * avatarsPerPage))

function AssistantAvatarPicker({ character, onSelect }: {
  character: string
  onSelect: (role: typeof ATHENA_CHARACTERS[number]) => void
}) {
  const [page, setPage] = useState(() => Math.max(0, avatarPages.findIndex(roles => roles.some(role => role.key === character))))
  const viewportId = useId()
  return <div className="im-assistant-avatar-picker">
    <div className="im-assistant-avatar-heading">
      <span>头像</span>
      <div className="im-assistant-avatar-controls">
        <IconButton icon="right" className="im-assistant-avatar-previous" label="上一页头像" aria-controls={viewportId}
          disabled={page === 0} onClick={() => setPage(page - 1)} />
        <IconButton icon="right" label="下一页头像" aria-controls={viewportId}
          disabled={page === avatarPages.length - 1} onClick={() => setPage(page + 1)} />
      </div>
    </div>
    <div className="im-assistant-characters" id={viewportId} role="group" aria-label="角色头像">
      <div className="im-assistant-avatar-track" style={{ transform: `translateX(-${page * 100}%)` }}>
        {avatarPages.map((roles, index) => <div className="im-assistant-avatar-page" key={index} aria-hidden={index !== page}
          ref={element => { if (element) element.inert = index !== page }}>
          {roles.map(role => <button type="button" key={role.key} title={role.name}
            aria-label={role.englishName} aria-pressed={character === role.key} onClick={() => onSelect(role)}>
            <Avatar name={role.englishName} athena character={role.key} />
            <span>{role.englishName}</span>
          </button>)}
        </div>)}
      </div>
    </div>
  </div>
}

function AssistantSelect({ compactLabel, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { compactLabel?: string }) {
  return <span className="im-assistant-select">
    <select {...props} />
    {compactLabel && <span className="im-assistant-select-caption" aria-hidden="true"><span>{compactLabel}</span></span>}
    <MessagingIcon name="right" />
  </span>
}

function modelValue({ provider, model }: AthenaModel) {
  return provider === defaultAthenaModel.provider && model === defaultAthenaModel.model ? '' : JSON.stringify([provider, model])
}

function AssistantModelSelect({ accountId, request, model, onChange }: {
  accountId: string; request: ProfileRequest; model?: AthenaModel; onChange(model?: AthenaModel): void
}) {
  const [catalog, setCatalog] = useState<MessagingResult<'athena-models'>>()
  const [unavailable, setUnavailable] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    void request({ action: 'athena-models', accountId }).then(groups => {
      if (current) setCatalog(groups)
    }, () => { if (current) setUnavailable(true) })
    return () => { current = false }
  }, [accountId, attempt, request])

  const groups = (catalog ?? []).map(group => ({ ...group, models: group.models.map(item => ({
    ...item, route: { provider: group.id, model: item.id }, value: modelValue({ provider: group.id, model: item.id })
  })) }))
  const choices = groups.flatMap(group => group.models)
  const selected = model ? modelValue(model) : ''
  return <>
    <label>
      <span>模型</span>
      <AssistantSelect value={selected} onChange={event => {
        const value = event.currentTarget.value
        onChange(value ? choices.find(choice => choice.value === value)?.route : undefined)
      }}>
        <option value="">{choices.find(choice => !choice.value)?.name ?? deepSeekFlash.name}（默认）</option>
        {selected && !choices.some(choice => choice.value === selected) &&
          <option value={selected} disabled>{model?.model}{catalog ? '（暂不可用）' : ''}</option>}
        {groups.map(group => group.models.some(item => item.value) &&
          <optgroup key={group.id} label={group.name}>
            {group.models.filter(item => item.value).map(item =>
              <option key={item.id} value={item.value}>{item.name}</option>)}
          </optgroup>)}
      </AssistantSelect>
    </label>
    {!catalog && <div className="im-assistant-model-status" role="status">
      {unavailable ? <>暂时无法加载模型列表
        <button type="button" onClick={() => { setUnavailable(false); setAttempt(value => value + 1) }}>重试</button>
      </> : '正在加载模型列表…'}
    </div>}
  </>
}

const resourcePaths = {
  permissions: 'M10 2l6.4 2.5V10q0 4.3-6.4 8-6.4-3.7-6.4-8V4.5L10 2Zm-3.2 7.5 2.1 2.1 4.1-4.1',
  memory: 'M3 9a7 7 0 1 1 2.1 6M3 5.3v4.3h4.3M10 6.5v4l2.6 1.6',
  skills: 'M8 3 9.8 8l5 1.8-5 1.8-1.8 5-1.8-5-5-1.8 5-1.8L8 3ZM15 2v5m-2.5-2.5h5M15 13v4m-2-2h4',
  library: 'M2 3.7Q5 2.2 10 4q5-1.8 8-.3v12.5Q15 15 10 17q-5-2-8-.8ZM10 4v13'
}
function ResourceIcon({name}: {name: keyof typeof resourcePaths}) {
  return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor"
    strokeWidth="1.55" strokeLinejoin="round" strokeLinecap="round"><path d={resourcePaths[name]} /></svg>
}

function AssistantResourceMenu({ label, title, action, caption, children, icon }: {
  icon?: keyof typeof resourcePaths
  label: string; title: string; action: string; caption: string; children: React.ReactNode
}) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)

  useLayoutEffect(() => {
    const button = trigger.current
    const panel = menu.current
    if (!button || !panel) return
    const doc = button.ownerDocument
    const win = doc.defaultView!
    const edge = 8
    const gap = 6
    button.setAttribute('popovertarget', id)
    panel.popover = 'auto'

    const position = () => {
      if (!panel.matches(':popover-open')) return
      const { right, top, bottom } = button.getBoundingClientRect()
      const below = bottom + gap
      const roomAbove = top - gap - edge
      const roomBelow = win.innerHeight - edge - below
      const space = Math.max(roomAbove, roomBelow)
      panel.style.maxHeight = Math.max(80, space) + 'px'
      const up = panel.offsetHeight > roomBelow && roomAbove >= roomBelow
      const maxLeft = win.innerWidth - edge - panel.offsetWidth
      panel.style.left = `${Math.max(edge, Math.min(maxLeft, right - panel.offsetWidth))}px`
      panel.style.top = `${Math.max(edge, up ? top - gap - panel.offsetHeight : below)}px`
      panel.style.visibility = 'visible'
    }
    const updateOpen = () => {
      const visible = panel.matches(':popover-open')
      setOpen(visible)
      if (visible) position()
      else panel.style.visibility = ''
    }
    // Reposition immediately when the async catalog replaces the loading row.
    const content = new MutationObserver(position)
    content.observe(panel, { childList: true, subtree: true })
    const resize = new ResizeObserver(position)
    resize.observe(panel)
    panel.addEventListener('toggle', updateOpen)
    win.addEventListener('resize', position)
    doc.addEventListener('scroll', position, true)
    return () => {
      content.disconnect()
      resize.disconnect()
      panel.removeEventListener('toggle', updateOpen)
      win.removeEventListener('resize', position)
      doc.removeEventListener('scroll', position, true)
    }
  }, [id])

  return <div className="im-assistant-resource-field" onKeyDown={event => {
    if (event.key !== 'Escape' || !menu.current?.matches(':popover-open')) return
    event.preventDefault()
    event.stopPropagation()
    menu.current.hidePopover()
    trigger.current?.focus({ preventScroll: true })
  }}>
    <span>{icon && <ResourceIcon name={icon} />}{label}</span>
    <button type="button" ref={trigger} aria-label={action} aria-description={caption} aria-expanded={open} aria-controls={id}>
      <span>{caption}</span> <MessagingIcon name="right" />
    </button>
    <div ref={menu} id={id} className="im-group-permissions" role="group" aria-label={title}>
      {open && children}
    </div>
  </div>
}

// Keep the full catalog description available for search and on hover.
const builtInUses = new Map([
  ['builtin:efund-ppt-maker', '把汇报材料整理成可编辑的 PPT'],
  ['builtin:ework-workbench-components', '设计工作台里的图表、表格和交互'],
  ['builtin:ework-free-data-sources', '查找公开数据源，核对来源和口径'],
  ['builtin:ework-finance-analysis', '分析财报，对比收益和风险'],
  ['builtin:ework-equity-research', '把研究结论、依据和风险写成研报']
])

function AssistantSkillList({ accountId, request, selected, change, skillCatalog, published, publish, snapshots, shared }: {
  skillCatalog: MessagingDirectory['assistantSkillCatalog']
  shared: boolean
  published: string[]; publish(ids: string[]): void; snapshots: AthenaProfile['instructionSkills']
  accountId: string; request: ProfileRequest; selected: string[]; change(ids: string[]): void
}) {
  const [catalog, setCatalog] = useState<MessagingResult<'athena-skills'>>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  useEffect(() => {
    let current = true
    void request({ action: 'athena-skills', accountId }).then(items => {
      if (current) setCatalog(items)
    }, () => { if (current) setFailed(true) })
    return () => { current = false }
  }, [accountId, request, attempt])
  if (failed) return <button type="button" onClick={() => { setFailed(false); setAttempt(attempt + 1) }}>技能加载失败，点击重试</button>
  if (!catalog) return <p role="status">正在加载技能…</p>
  const missing = [...new Set([...selected, ...published, ...(snapshots ?? []).map(item => item.id)])].filter(id => !catalog.some(item => item.id === id))
  const items = [...missing.map(id => ({ id, name: snapshots?.find(s => s.id === id)?.name ?? '已移除的技能', description: snapshots?.find(s => s.id === id)?.description ?? '', enabled: false, portableInstructions: false })), ...catalog]
  const term = query.trim().toLowerCase()
  const results = items.filter(item => [item.name, item.description, builtInUses.get(item.id)].join(' ').toLowerCase().includes(term))
  return <div className="im-assistant-skills">
    <input type="search" aria-label="搜索技能" placeholder={items.length > 5 ? '按名称或用途搜索 ' + items.length + ' 项技能' : '按名称或用途搜索技能'} value={query}
      onChange={event => setQuery(event.currentTarget.value)}
      onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }} />
    <div className="im-assistant-skill-list" style={{ height: Math.min(5, Math.max(1, items.length)) * 57 }}>
      {results.map(item => {
        const synced = published.includes(item.id)
        const checked = selected.includes(item.id) || synced
        const snapshot = snapshots?.find(skill => skill.id === item.id)
        const unavailable = !item.enabled && !snapshot
        const usage = builtInUses.get(item.id) ?? item.description
        return <div key={item.id} className="im-skill-option">
          <button type="button" role="switch" className="im-group-permission-row"
            aria-checked={checked} disabled={!checked && unavailable} title={item.description} aria-description={usage}
            onClick={() => {
              if (checked) {
                if (selected.includes(item.id)) change(selected.filter(id => id !== item.id))
                if (synced) publish(published.filter(id => id !== item.id))
              } else {
                if (item.enabled) change([...selected, item.id])
                if (snapshot || item.portableInstructions) publish([...published, item.id])
              }
            }}>
            <span className="im-skill-description">
              <span>{item.name}{unavailable && '（已停用）'}</span>
              {usage && <small aria-hidden="true">{usage}</small>}
            </span>
            <span className="im-assistant-switch" aria-hidden="true" />
          </button>
        </div>
      })}
      {!results.length && <p role="status">{items.length ? '没有匹配的技能' : '暂无技能，请先在插件中添加。'}</p>}
    </div>
    <SkillSyncNote catalog={skillCatalog} selected={items.filter(item => selected.includes(item.id))} shared={shared} />
  </div>
}

function AssistantPermissionMenu({ permissions, mentionEnabled, contactChat, toggleMention, knowledgeShared, canToggleKnowledge, toggleKnowledge, contactKnowledge, togglePermission }: {
  permissions: AthenaGroupPermissions
  mentionEnabled: boolean
  contactChat: boolean
  toggleMention(): void
  knowledgeShared: boolean
  canToggleKnowledge: boolean
  toggleKnowledge(): void
  contactKnowledge: { enabled: boolean; available: boolean; toggle(): void }
  togglePermission(key: keyof AthenaGroupPermissions): void
}) {
  const count = groupPermissionFields.filter(([key]) => permissions[key]).length
  const caption = !mentionEnabled ? '仅自己' : contactChat ? '群聊和私聊' : '可在群里 @'
  return <AssistantResourceMenu label={contactChat ? '使用权限' : '使用范围'} icon={contactChat ? 'permissions' : undefined} title="使用范围" action="设置使用范围" caption={caption}>
    <div className="im-assistant-scope">
      <strong>谁可以和它聊天</strong>
      <PermissionSwitch label={contactChat ? '群成员可以 @，联系人可以私聊' : '群成员可以 @ 它'}
        enabled={mentionEnabled} toggle={toggleMention} />
      {!mentionEnabled ? <p>现在只有你可以使用，其他人无法通过它查资料。</p> : <>
        <strong>谁还能查阅所选知识库</strong>
        <PermissionSwitch label="群成员" enabled={knowledgeShared} disabled={!canToggleKnowledge} toggle={toggleKnowledge} />
        {contactChat && <PermissionSwitch label="私聊的联系人" enabled={contactKnowledge.enabled}
          disabled={!contactKnowledge.available && !contactKnowledge.enabled} toggle={contactKnowledge.toggle} />}
        <p>{!canToggleKnowledge ? '全部知识库仅限你私聊时使用。要分享，请先选一个文件夹或云端知识库。'
          : contactChat && !contactKnowledge.available ? '联系人只能查云端知识库。群聊查本机文件夹时，你的电脑需要在线。'
          : '开启后，回复可能引用资料原文。'}</p>
        <details>
          <summary>我在群里可让它做什么<span>{count ? '已开 ' + count + ' 项' : '均已关闭'}</span></summary>
          <p>只有你能发起这些本机操作，其他群成员不能控制你的电脑。</p>
          <div className="im-group-permission-list">
            {groupPermissionFields.map(([key, label]) => <PermissionSwitch key={key} label={label}
              enabled={permissions[key]} toggle={() => togglePermission(key)} />)}
          </div>
        </details>
      </>}
    </div>
  </AssistantResourceMenu>
}

function PermissionSwitch({ label, enabled, disabled, toggle }: {
  label: string; enabled: boolean; disabled?: boolean; toggle(): void
}) {
  return <button type="button" role="switch" className="im-group-permission-row" aria-checked={enabled}
    disabled={disabled} onClick={toggle}>
    <span>{label}</span>
    <span className="im-assistant-switch" aria-hidden="true" />
  </button>
}

const memoryKindLabels = { preference: '偏好', background: '背景', decision: '约定', progress: '进度' }

export function AssistantMemorySettings({ accountId, assistantId, request, accountSync, back, backLabel = '返回设置', onToggle, onSaved }: {
  accountId: string
  assistantId: string
  request: ProfileRequest
  accountSync?: MessagingSnapshot['assistantAccountSync']
  back(): void
  backLabel?: string
  onToggle?(): void
  onSaved?(document: AssistantMemoryDocument): void
}) {
  const [memory, setMemory] = useState<AssistantMemoryDocument>()
  const [draft, setDraft] = useState<string>()
  const [search, setSearch] = useState('')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const editing = draft !== undefined
  const terms = search.normalize('NFKC').toLowerCase().trim().split(/\s+/u).filter(Boolean)
  const matching = memory?.rows.filter(row => {
    const text = `${row.title} ${row.content} ${memoryKindLabels[row.kind] ?? ''}`.normalize('NFKC').toLowerCase()
    return terms.every(term => text.includes(term))
  }) ?? []
  const syncRevision = accountSync?.revision
  useEffect(() => {
    if (editing || working) return
    let current = true
    void request({ action: 'athena-memory', accountId, assistantId, command: { type: 'document-read' } }).then(value => {
      if (current) setMemory(value)
    }, failure => {
      if (current) setError(failure instanceof Error ? failure.message : '暂时无法读取记忆。')
    })
    return () => { current = false }
  }, [accountId, assistantId, editing, loadAttempt, request, syncRevision, working])

  async function change(command: AssistantMemoryCommand) {
    setWorking(true)
    setError('')
    try {
      const updated = await request({ action: 'athena-memory', accountId, assistantId, command })
      setMemory(updated)
      if (!updated.error || command.type === 'settings') onSaved?.(updated)
      if (command.type === 'settings') onToggle?.()
      if (command.type === 'document-save' && !updated.error) setDraft(undefined)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '暂时无法保存记忆。')
    } finally {
      setWorking(false)
    }
  }

  const close = () => { if (!working) back() }
  const retry = () => {
    setError('')
    setMemory(undefined)
    setDraft(undefined)
    setLoadAttempt(value => value + 1)
  }
  return <Modal name="智能体记忆" className="im-assistant-settings im-assistant-memory" dismiss={close}>
    {memory ? <form onSubmit={event => {
      event.preventDefault()
      if (editing && !working && draft !== memory.content)
        void change({ type: 'document-save', content: draft, expectedHash: memory.hash })
    }}>
      <div className="im-assistant-memory-switch-row">
        <div><strong>使用记忆</strong><p>在私聊或你在群里 @ 此智能体时，提炼和使用它的长期记忆。</p>
          {accountSync && <p>{accountSync.status === 'pending' ? '记忆正在等待账号同步。' : '记忆开关和已保存的长期记忆会随账号同步。'}</p>}</div>
        <button type="button" role="switch" aria-label="使用记忆" aria-checked={memory.enabled}
          className="im-assistant-switch" disabled={working}
          onClick={() => void change({ type: 'settings', use: !memory.enabled })} />
      </div>
      {editing ? <label className="im-assistant-memory-edit">
        <span>编辑记忆</span>
        <textarea aria-label="记忆内容" autoFocus spellCheck={false} value={draft} disabled={working}
          onChange={event => setDraft(event.currentTarget.value)} aria-describedby="im-assistant-memory-format" />
        <span id="im-assistant-memory-format">使用 Markdown 编辑，用 --- 分隔不同记忆。</span>
      </label> : <>
        {memory.rows.length > 0 && <input type="search" className="im-assistant-memory-search" aria-label="搜索记忆"
          placeholder="搜索记忆" value={search} onChange={event => setSearch(event.currentTarget.value)} />}
        <div className="im-assistant-memory-preview" aria-label="记忆内容">
          {matching.length ? matching.map(row => <article key={row.id}>
            <strong>{row.title}</strong>
            {row.lastConfirmedAt > 0 && <small>{memoryKindLabels[row.kind]} · {new Date(row.lastConfirmedAt).toLocaleDateString()}</small>}
            <p>{row.content}</p>
          </article>) : <p>{terms.length ? '没有匹配的记忆。' : '还没有记忆。'}</p>}
        </div>
      </>}
      {(error || memory.error) && <p role="alert" className="im-contact-error">{error || memory.error}</p>}
      <footer>
        {editing ? <>
          {(error || memory.error) && <button type="button" className="im-secondary" disabled={working}
            onClick={retry}>放弃修改并重读</button>}
          <button type="button" className="im-secondary" disabled={working} onClick={() => { setDraft(undefined); setError('') }}>取消编辑</button>
          <button type="submit" className="im-primary" disabled={working || draft === memory.content}>{working ? '正在保存…' : '保存记忆'}</button>
        </> : <>
          <button type="button" className="im-secondary" disabled={working} onClick={close}>{backLabel}</button>
          <button type="button" className="im-primary" disabled={working} onClick={() => { setError(''); setDraft(memory.content) }}>编辑</button>
        </>}
      </footer>
    </form> : <>
      <p className={error ? 'im-contact-error' : 'im-dialog-text'} role={error ? 'alert' : 'status'}>{error || '正在读取记忆…'}</p>
      <footer>
        <button type="button" className="im-secondary" onClick={close}>{backLabel}</button>
        {error && <button type="button" className="im-primary" onClick={retry}>重试</button>}
      </footer>
    </>}
  </Modal>
}

export function AssistantSettings({ accountId, assistantId, request, accountSync, cloudKnowledgeAvailable, skillCatalog, primaryAssistantName, dismiss, remove, saved, section }: {
  accountId: string
  assistantId?: string
  request: ProfileRequest
  accountSync?: MessagingSnapshot['assistantAccountSync']
  cloudKnowledgeAvailable: boolean
  skillCatalog?: MessagingDirectory['assistantSkillCatalog']
  primaryAssistantName: string
  section?: 'profile' | 'capabilities'
  dismiss: () => void
  remove?: () => void
  saved: (created?: MessagingConversation) => void
}) {
  const creating = assistantId === undefined
  const [showMemory, setShowMemory] = useState(false)
  const [profile, setProfile] = useState<AthenaProfile | undefined>(creating ? {
    ...DEFAULT_ATHENA_PROFILE, groupMentionEnabled: false, groupPermissions: { readFiles: false, device: false, share: false, screenshot: false }
  } : undefined)
  const [publishSkillIds, setPublishSkillIds] = useState<string[]>()
  const [initialProfile, setInitialProfile] = useState<AthenaProfile>()
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [folders, setFolders] = useState<MessagingResult<'athena-knowledge-folders'>>()
  const [folderError, setFolderError] = useState(false)
  const [folderAttempt, setFolderAttempt] = useState(0)
  const knowledgeHint = useId()
  useEffect(() => {
    if (section === 'profile') return
    let current = true
    void request({ action: 'athena-knowledge-folders', accountId }).then(value => {
      if (current) setFolders(value)
    }, () => { if (current) setFolderError(true) })
    return () => { current = false }
  }, [accountId, folderAttempt, request, section])
  useEffect(() => {
    if (creating) return
    let current = true
    void request({ action: 'athena-profile', accountId, assistantId }).then(value => {
      if (current) {
        setProfile(value)
        setInitialProfile(value)
      }
    }, () => { if (current) setError('暂时无法读取助手设置。') })
    return () => { current = false }
  }, [accountId, assistantId, creating, loadAttempt, request])

  const [simple, setSimple] = useState(false)
  const [brief, setBrief] = useState<AssistantBrief>()
  const [planning, setPlanning] = useState(false)
  const [plan, setPlan] = useState<AssistantPlan>()
  const [pendingMemory, setPendingMemory] = useState<boolean>()
  const [retryMemory, setRetryMemory] = useState<{ use: boolean; created?: MessagingConversation }>()
  const [showAvatars, setShowAvatars] = useState(false)
  const fields = useRef<HTMLDivElement>(null)
  const avatarList = useId()
  useLayoutEffect(() => { fields.current?.scrollTo(0, 0) }, [simple, plan])
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  if (showMemory && assistantId) return <AssistantMemorySettings
    accountId={accountId} assistantId={assistantId} request={request} accountSync={accountSync}
    onToggle={() => setPendingMemory(undefined)} back={() => setShowMemory(false)} />

  const close = () => {
    if (saving) return
    if (retryMemory) saved(retryMemory.created)
    else dismiss()
  }
  const title = section === 'profile' ? '角色设定' : section === 'capabilities' ? '知识与技能' : creating ? '创建智能体' : '助手设置'
  if (!profile) return <Modal name={title} className="im-assistant-settings" dismiss={close}>
    {error ? <>
      <p className="im-contact-error" role="alert">{error}</p>
      <footer><button className="im-secondary" type="button" onClick={() => { setError(''); setLoadAttempt(attempt => attempt + 1) }}>重试</button></footer>
    </> : <p className="im-dialog-text" role="status">正在读取设置…</p>}
  </Modal>

  const selectedLocalFolder = profile.knowledgeFolderId ? folders?.find(folder => folder.id === profile.knowledgeFolderId) : undefined
  const published = publishSkillIds ?? profile.instructionSkills?.map(s => s.id) ?? []
  const skillCount = new Set([...(profile.skillIds ?? []), ...published]).size
  const allKnowledge = !profile.cloudKnowledge && !profile.knowledgeFolderId
  const knowledgeShared = profile.shareGroupKnowledge === true
  const readers = profile.groupMentionEnabled === false ? [] :
    [knowledgeShared && '群成员', profile.shareContactCloudKnowledge && '联系人'].filter(Boolean)
  const primary = assistantId === MESSAGING_ATHENA
  const proposed: AthenaProfile = plan ? { ...plan.settings, model: profile.model,
    ...(primary && { name: profile.name, character: profile.character, appearance: profile.appearance }),
    groupSharedMemory: profile.groupSharedMemory, instructionSkills: profile.instructionSkills } : profile
  const keepSkill = (id: string) => !plan || plan.skills.some(skill => skill.id === id)
  const proposedPublishIds = plan && published.some(id => !keepSkill(id)) ? published.filter(keepSkill) : publishSkillIds
  const input = brief ?? assistantBrief(profile.persona)
  const busy = saving || planning

  function switchMode(next: boolean) {
    if (simple === next || busy) return
    if (plan) {
      // Carry the preview into the standard form for fine tuning, without writing it yet.
      setProfile({ ...proposed, instructionSkills: proposed.instructionSkills?.filter(skill => keepSkill(skill.id)) })
      setPublishSkillIds(proposedPublishIds)
      setPendingMemory(plan.memory.change)
      setPlan(undefined)
    }
    setError('')
    setSimple(next)
  }
  async function applyMemory(use: boolean, created?: MessagingConversation) {
    const target = created?.id ?? assistantId
    if (!target) return
    try {
      const updated = await request({ action: 'athena-memory', accountId, assistantId: target, command: { type: 'settings', use } })
      if (updated.enabled !== use) throw Error('未更新')
      if (mounted.current) saved(created)
    } catch {
      // The assistant may already exist. A retry must never create a second copy.
      setRetryMemory({ use, created })
      setSaving(false)
    }
  }
  async function submit(appearance = proposed.appearance) {
    if (busy || plan?.reviewRequired) return
    setError('')
    if (simple && !plan) {
      setPlanning(true)
      try {
        assistantPersona(input)
        const result = await request({ action: 'plan-assistant', accountId, assistantId, brief: input,
          draft: assistantPlanDraft(proposed), retainedSkillIds: publishSkillIds })
        if (mounted.current) setPlan(result)
      } catch (failure) {
        setError(settingsError(failure, '暂时无法生成配置，请重试。'))
      } finally { setPlanning(false) }
      return
    }
    setSaving(true)
    try {
      const payload = { accountId, profile: primary && appearance ? { ...proposed, appearance } : proposed, publishSkillIds: proposedPublishIds }
      const created = creating ? await request({ action: 'create-assistant', ...payload }) : undefined
      if (!creating) await request({ action: 'save-athena-profile', assistantId, initialProfile, ...payload })
      const memory = plan ? plan.memory.change : pendingMemory
      if (memory !== undefined) await applyMemory(memory, created)
      else if (mounted.current) saved(created)
    } catch (failure) {
      setError(settingsError(failure, creating ? '暂时无法添加智能体。' : '暂时无法保存助手设置。'))
      setSaving(false)
    }
  }

  if (primary && showAvatars) {
    const staged = profile !== initialProfile || pendingMemory !== undefined || publishSkillIds !== undefined
    return <FigureEditor initial={{ id: accountId, character: profile.character, appearance: profile.appearance }}
      staged={staged} saving={saving} error={error}
      dismiss={() => { setShowAvatars(false); setError('') }}
      apply={appearance => {
        if (!staged) return void submit(appearance)
        setProfile({ ...profile, appearance })
        setShowAvatars(false)
      }} />
  }
  if (retryMemory) return <Modal name={title} className="im-assistant-settings" dismiss={close}>
    <p role="alert" className="im-dialog-text">智能体资料已保存，但长期记忆未能{retryMemory.use ? '开启' : '关闭'}。可单独重试，也可以稍后在记忆设置中调整。</p>
    <footer>
      <button type="button" className="im-secondary" disabled={saving} onClick={close}>完成</button>
      <button type="button" className="im-primary" disabled={saving}
        onClick={() => { setSaving(true); void applyMemory(retryMemory.use, retryMemory.created) }}>{saving ? '正在重试…' : '重试记忆设置'}</button>
    </footer>
  </Modal>
  const libraryField = <label>
    <span id={knowledgeHint + '-label'}>{primary && <ResourceIcon name="library" />}知识库</span>
    <AssistantSelect aria-labelledby={knowledgeHint + '-label'} aria-describedby={knowledgeHint}
      compactLabel={allKnowledge ? '全部知识库' : selectedLocalFolder?.name} title={selectedLocalFolder?.name}
      value={profile.cloudKnowledge ? 'cloud' : profile.knowledgeFolderId ?? ''} onChange={event => {
        const choice = event.currentTarget.value
        setProfile({ ...profile, cloudKnowledge: choice === 'cloud',
          knowledgeFolderId: choice && choice !== 'cloud' ? choice : undefined,
          shareContactCloudKnowledge: false, shareGroupKnowledge: false })
      }}>
      <option value="">全部知识库（仅限本人私聊）</option>
      {(cloudKnowledgeAvailable || profile.cloudKnowledge) &&
        <option value="cloud" disabled={!cloudKnowledgeAvailable}>{cloudKnowledgeDisplayName(primaryAssistantName)}{!cloudKnowledgeAvailable && '（暂不可用）'}</option>}
      {profile.knowledgeFolderId && !selectedLocalFolder &&
        <option value={profile.knowledgeFolderId} disabled>{folders ? '已选文件夹在本机不可用' : '已选文件夹'}</option>}
      {folders?.map(folder => <option value={folder.id} key={folder.id}>{folder.name}（需主人在线）</option>)}
    </AssistantSelect>
  </label>
  const memoryField = !creating && !section && <div className="im-assistant-resource-field">
    <span>{primary && <ResourceIcon name="memory" />}长期记忆</span>
    <button type="button" aria-label="查看与编辑记忆" aria-haspopup="dialog" onClick={() => setShowMemory(true)}>
      <span>{pendingMemory === undefined ? '查看与编辑' : pendingMemory ? '待开启' : '待关闭'}</span> <MessagingIcon name="right" />
    </button>
  </div>
  const skillsField = <AssistantResourceMenu icon={primary ? 'skills' : undefined} label="技能" title="智能体技能" action="设置技能"
    caption={skillCount ? '已选 ' + skillCount + ' 项' : '设置技能'}>
    <AssistantSkillList skillCatalog={skillCatalog} snapshots={initialProfile?.instructionSkills} shared={profile.groupMentionEnabled !== false}
      published={published} publish={setPublishSkillIds} accountId={accountId} request={request} selected={profile.skillIds ?? []}
      change={skillIds => setProfile({ ...profile, skillIds })} />
  </AssistantResourceMenu>
  const permissionsField = <AssistantPermissionMenu permissions={assistantGroupPermissions(profile)} mentionEnabled={profile.groupMentionEnabled !== false}
    contactChat={assistantId === MESSAGING_ATHENA}
    toggleMention={() => setProfile({ ...profile, groupMentionEnabled: profile.groupMentionEnabled === false,
      shareGroupKnowledge: false, shareContactCloudKnowledge: false })}
    knowledgeShared={knowledgeShared} canToggleKnowledge={knowledgeShared || !!selectedLocalFolder || (!!profile.cloudKnowledge && cloudKnowledgeAvailable)}
    toggleKnowledge={() => setProfile({ ...profile, shareGroupKnowledge: !knowledgeShared })}
    contactKnowledge={{
      enabled: profile.shareContactCloudKnowledge === true,
      available: !!profile.cloudKnowledge && cloudKnowledgeAvailable,
      toggle: () => setProfile({ ...profile, shareContactCloudKnowledge: !profile.shareContactCloudKnowledge })
    }}
    togglePermission={key => {
      const permissions = assistantGroupPermissions(profile)
      setProfile({ ...profile, groupPermissions: { ...permissions, [key]: !permissions[key] } })
    }} />
  const modes = !section && <div className="im-assistant-mode" role="group" aria-label="配置模式">
    <button type="button" aria-pressed={simple} disabled={busy} onClick={() => switchMode(true)}>简单模式</button>
    <button type="button" aria-pressed={!simple} disabled={busy} onClick={() => switchMode(false)}>标准模式</button>
  </div>
  return <Modal name={title} className={primary ? 'im-assistant-settings im-twin-settings' : 'im-assistant-settings'}
    actions={primary && modes} dismiss={close}>
    {!primary && modes}
    <form onSubmit={event => { event.preventDefault(); void submit() }}>
      {primary && <FigurePreview person={{ id: accountId, character: profile.character, appearance: profile.appearance }}
        disabled={busy} edit={() => { setError(''); setShowAvatars(true) }} />}
      <div ref={fields} className="im-assistant-settings-fields">
        {accountSync?.status === 'pending' && <p className="im-dialog-text" role="status">智能体资料正在等待账号同步。</p>}
        <fieldset disabled={busy}>
          {simple ? plan ? <PlanPreview plan={{ ...plan, settings: proposed }} primary={primary} accountId={accountId}
            skillCatalog={skillCatalog} /> :
            <SimpleBrief value={input} change={setBrief} loading={planning} /> : <>
            {section !== 'capabilities' && <>
              <div className="im-assistant-identity">
                {!primary && <button type="button" className="im-change-avatar"
                  aria-expanded={showAvatars} aria-controls={avatarList} onClick={() => setShowAvatars(!showAvatars)}>
                  <Avatar athena name={profile.name} character={profile.character} />
                  <span>{showAvatars ? '收起头像' : '更换头像'}</span>
                </button>}
                <label>
                  <span>助手名称</span>
                  {primary ? <span className="im-twin-name" title={profile.name + ' · 随账号名称更新'}>
                    <input readOnly aria-readonly="true" value={profile.name} />
                    <svg aria-hidden="true" viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.35">
                      <rect x="3" y="7" width="10" height="7.5" rx="2" /><path d="M5 7V4.7a3 3 0 0 1 6 0V7M8 10v1.8" />
                    </svg>
                  </span> : <input value={profile.name} maxLength={ATHENA_NAME_LIMIT} placeholder={athenaCharacter(profile.character)?.englishName}
                    onChange={event => setProfile({ ...profile, name: event.target.value })} />}
                </label>
                <AssistantModelSelect accountId={accountId} request={request} model={profile.model}
                  onChange={model => setProfile(value => value && { ...value, model })} />
              </div>
              {!primary && <div id={avatarList} hidden={!showAvatars}>
                {showAvatars && <AssistantAvatarPicker character={profile.character} onSelect={role => {
                  const customName = profile.name && profile.name !== athenaCharacter(profile.character)?.englishName
                  setProfile({ ...profile, character: role.key, name: customName ? profile.name : role.englishName })
                }} />}
              </div>}
              <label>
                <span>角色设定</span>
                <textarea value={profile.persona} rows={4} maxLength={ATHENA_PERSONA_LIMIT}
                  placeholder="例如，作为我的研究助理，先给结论，再列依据。"
                  onChange={event => { setBrief(undefined); setProfile({ ...profile, persona: event.target.value }) }} />
              </label>
            </>}
            {section !== 'profile' && <>
              <div className="im-assistant-resources">
                {primary ? <>{permissionsField}{memoryField}{skillsField}{libraryField}</>
                  : <>{libraryField}{memoryField}{skillsField}{permissionsField}</>}
              </div>
              <p id={knowledgeHint}>{selectedLocalFolder && '查询本机资料需你的电脑在线。'}{allKnowledge
                ? '仅你与智能体私聊时可查阅全部知识库。联系人私聊和群聊均无法查阅。'
                : readers.length ? readers.join('和') + '也可以查询所选知识库，回复可能引用原文。' : '仅你可查阅所选资料。可在「使用范围」中调整。'}</p>
              {folderError && <div className="im-assistant-model-status" role="status">暂时无法加载知识库
                <button type="button" onClick={() => { setFolderError(false); setFolderAttempt(value => value + 1) }}>重试</button>
              </div>}
              {pendingMemory !== undefined && <div className="im-assistant-model-status">
                保存时将{pendingMemory ? '开启' : '关闭'}长期记忆，已有记忆会保留。
                <button type="button" onClick={() => setPendingMemory(undefined)}>撤销</button>
              </div>}
              {(cloudKnowledgeAvailable || profile.groupSharedMemory) && <details className="im-assistant-group-notes">
                <summary>群聊共享记忆</summary>
                <label>
                  <span>记忆内容</span>
                  <textarea value={profile.groupSharedMemory ?? ''} rows={3} maxLength={ATHENA_GROUP_MEMORY_LIMIT}
                    aria-describedby={knowledgeHint + '-group-note'}
                    onChange={event => setProfile({ ...profile, groupSharedMemory: event.currentTarget.value })} />
                </label>
                <p id={knowledgeHint + '-group-note'}>只填写可以公开的信息。群成员可能在回复里看到这些内容。</p>
              </details>}
            </>}
          </>}
        </fieldset>
      </div>
      {error && <p className="im-contact-error" role="alert">{error}</p>}
      <footer>
        {!simple && remove && <button className="im-secondary im-assistant-remove" type="button" disabled={busy} onClick={remove}>
          <MessagingIcon name="trash" />删除智能体
        </button>}
        {plan ? <button className="im-secondary" type="button" disabled={busy}
          onClick={() => { setPlan(undefined); setError('') }}>修改描述</button>
          : <button className="im-secondary" type="button" disabled={saving} onClick={close}>取消</button>}
        <button className="im-primary" type="submit" disabled={busy || plan?.reviewRequired || (simple && !plan && (!input.role.trim() || !input.capabilities.trim()))}>
          {planning ? '正在配置…' : simple && !plan ? '智能配置' : saving ? '正在保存…' : creating ? plan ? '确认添加' : '添加' : plan ? '保存并应用' : '保存'}
        </button>
      </footer>
    </form>
  </Modal>
}

function settingsError(failure: unknown, fallback: string) {
  const text = failure instanceof Error ? failure.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : ''
  return text.length <= 140 && /[\p{Script=Han}]/u.test(text) ? text : fallback
}
