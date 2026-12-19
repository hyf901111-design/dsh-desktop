import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { deepSeekFlash } from '../../../packages/dsh-research-task-runtime/deepseek-flash.js'
import { defaultAthenaModel, type AthenaModel } from '../../../packages/dsh-research-task-runtime/athena-model.js'
import { ATHENA_CHARACTERS, ATHENA_GROUP_MEMORY_LIMIT, ATHENA_NAME_LIMIT, ATHENA_PERSONA_LIMIT, DEFAULT_ATHENA_PROFILE, assistantGroupPermissions, athenaCharacter, type AthenaGroupPermissions, type AthenaProfile } from '../../shared/athena-profile'
import type { MessagingDirectory, AssistantMemoryCommand, AssistantMemoryDocument, MessagingConversation, MessagingRequest, MessagingResult, MessagingSnapshot } from '../../shared/messaging'
import { MESSAGING_ATHENA } from '../../shared/messaging'
import { cloudKnowledgeDisplayName } from '../../shared/cloud-knowledge'
import { Avatar, IconButton, Modal } from './components'
import { MessagingIcon } from './icons'

type ProfileAction = 'athena-skills' | 'athena-profile' | 'save-athena-profile' | 'athena-models' | 'athena-knowledge-folders' | 'athena-memory' | 'create-assistant'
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
    {compactLabel && <span className="im-assistant-select-caption" aria-hidden="true">{compactLabel}</span>}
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

function AssistantResourceMenu({ label, title, action, caption, children }: {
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
      const above = top - gap - panel.offsetHeight
      const maxTop = win.innerHeight - edge - panel.offsetHeight
      const maxLeft = win.innerWidth - edge - panel.offsetWidth
      panel.style.left = `${Math.max(edge, Math.min(maxLeft, right - panel.offsetWidth))}px`
      panel.style.top = `${Math.max(edge, below > maxTop && above >= edge ? above : Math.min(below, maxTop))}px`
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
    <span>{label}</span>
    <button type="button" ref={trigger} aria-label={action} aria-expanded={open} aria-controls={id}>
      <span>{caption}</span> <MessagingIcon name="right" />
    </button>
    <div ref={menu} id={id} className="im-group-permissions" role="group" aria-label={title}>
      {open && children}
    </div>
  </div>
}

function AssistantSkillList({ accountId, request, selected, change, skillCatalog, published, publish, snapshots }: {
  skillCatalog: MessagingDirectory['assistantSkillCatalog']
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
  const missing = [...new Set([...selected, ...published])].filter(id => !catalog.some(item => item.id === id))
  const items = [...missing.map(id => ({ id, name: snapshots?.find(s => s.id === id)?.name ?? '已移除的技能', description: id, enabled: false, portableInstructions: false })), ...catalog]
  const results = items.filter(item => (item.name + ' ' + item.description).toLowerCase().includes(query.trim().toLowerCase()))
  return <div className="im-assistant-skills">
    <input type="search" aria-label="搜索技能" placeholder="搜索技能" value={query}
      onChange={event => setQuery(event.currentTarget.value)}
      onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }} />
    <div className="im-assistant-skill-list" style={{ height: Math.max(1, items.length) * 38 }}>
      {results.map(item => {
        const checked = selected.includes(item.id)
        const shared = published.includes(item.id)
        const native = skillCatalog?.native.includes(item.id)
        const canPublish = skillCatalog && item.portableInstructions && item.enabled
        const setShared = (on: boolean) => publish(on ? [...published, item.id] : published.filter(id => id !== item.id))
        return <div key={item.id} className="im-skill-option">
          <button type="button" role="switch" className="im-group-permission-row"
            aria-checked={checked} disabled={!checked && !item.enabled} title={item.description}
            onClick={() => {
              change(checked ? selected.filter(id => id !== item.id) : [...selected, item.id])
              if (checked && shared) setShared(false)
              if (!checked && canPublish && !shared) setShared(true)
            }}>
            <span>{item.name}{native && <small> · 云端</small>}{!item.enabled && '（本机不可用）'}</span>
            <span className="im-assistant-switch" aria-hidden="true" />
          </button>
          {skillCatalog && (shared || (checked && canPublish)) && <button type="button" className="im-skill-share"
            aria-label={item.name + '同步指令到云端'} aria-pressed={shared} onClick={() => setShared(!shared)}>
            {shared ? '云端指令 ✓' : '仅本机'}
          </button>}
        </div>
      })}
      {!results.length && <p role="status">{items.length ? '没有匹配的技能' : '暂无技能，请先在插件中添加。'}</p>}
    </div>
    <p>{skillCatalog
      ? '自装技能默认同步名称、说明和 SKILL.md 正文，联系人和群友可离线调用。点「云端指令」可改为仅本机。请勿包含敏感信息。脚本和本机工具仅限本机。'
      : '当前服务未提供云端技能目录，新增技能仅在本机使用。'}</p>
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
  return <AssistantResourceMenu label="权限" title="群聊权限" action="设置群聊权限" caption="设置权限">
    <button type="button" role="switch" className="im-group-permission-row" aria-checked={mentionEnabled} onClick={toggleMention}>
      <span>{contactChat ? '允许被 @ 或私聊' : '允许群成员 @'}</span>
      <span className="im-assistant-switch" aria-hidden="true" />
    </button>
    <button type="button" role="switch" className="im-group-permission-row" aria-checked={knowledgeShared}
      disabled={!canToggleKnowledge} onClick={toggleKnowledge}>
      <span>允许群成员查阅所选知识库</span>
      <span className="im-assistant-switch" aria-hidden="true" />
    </button>
    {contactChat && <button type="button" role="switch" className="im-group-permission-row"
      aria-checked={contactKnowledge.enabled} disabled={!contactKnowledge.available && !contactKnowledge.enabled}
      title={contactKnowledge.available ? undefined : '请先选择可用的云端知识库'}
      onClick={contactKnowledge.toggle}>
      <span>允许联系人私聊查云端知识库</span>
      <span className="im-assistant-switch" aria-hidden="true" />
    </button>}
    <p>以下权限仅在本机生效，只有你能发起。</p>
    <div className="im-group-permission-list">
      {groupPermissionFields.map(([key, label]) => <button key={key} type="button" role="switch"
        className="im-group-permission-row" aria-checked={permissions[key]} onClick={() => togglePermission(key)}>
        <span>{label}</span>
        <span className="im-assistant-switch" aria-hidden="true" />
      </button>)}
    </div>
  </AssistantResourceMenu>
}

const memoryKindLabels = { preference: '偏好', background: '背景', decision: '约定', progress: '进度' }

export function AssistantMemorySettings({ accountId, assistantId, request, accountSync, back, backLabel = '返回设置' }: {
  accountId: string
  assistantId: string
  request: ProfileRequest
  accountSync?: MessagingSnapshot['assistantAccountSync']
  back(): void
  backLabel?: string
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
  const [profile, setProfile] = useState<AthenaProfile | undefined>(creating ? DEFAULT_ATHENA_PROFILE : undefined)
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

  if (showMemory && assistantId) return <AssistantMemorySettings
    accountId={accountId} assistantId={assistantId} request={request} accountSync={accountSync} back={() => setShowMemory(false)} />

  const close = () => { if (!saving) dismiss() }
  const selectedLocalFolder = profile?.knowledgeFolderId && folders?.some(folder => folder.id === profile.knowledgeFolderId)
  const published = publishSkillIds ?? profile?.instructionSkills?.map(s => s.id) ?? []
  const skillCount = new Set([...(profile?.skillIds ?? []), ...published]).size
  const allKnowledge = !profile?.cloudKnowledge && !profile?.knowledgeFolderId
  const knowledgeShared = profile?.shareGroupKnowledge === true
  const title = section === 'profile' ? '角色设定' : section === 'capabilities' ? '知识与技能' : creating ? '创建智能体' : '助手设置'
  return <Modal name={title} className="im-assistant-settings" dismiss={close}>
    {profile ? <form onSubmit={async event => {
      event.preventDefault()
      if (saving) return
      setSaving(true)
      setError('')
      try {
        if (creating) saved(await request({ action: 'create-assistant', accountId, profile, publishSkillIds }))
        else {
          await request({ action: 'save-athena-profile', accountId, assistantId, profile, initialProfile, publishSkillIds })
          saved()
        }
      } catch (error) {
        setError(error instanceof Error ? error.message : creating ? '暂时无法添加智能体。' : '暂时无法保存助手设置。')
        setSaving(false)
      }
    }}>
      <div className="im-assistant-settings-fields">
        {accountSync && <p className="im-dialog-text" role="status">{accountSync.status === 'pending'
          ? '智能体资料正在等待账号同步。'
          : '智能体资料和长期记忆随账号同步。'}</p>}
        <fieldset disabled={saving}>
          {section !== 'capabilities' && <><AssistantAvatarPicker character={profile.character} onSelect={role => {
            if (profile.character !== role.key) setProfile({ ...profile, character: role.key, name: role.englishName })
          }} />
          <label>
            <span>助手名称</span>
            <input value={profile.name} maxLength={ATHENA_NAME_LIMIT} placeholder={athenaCharacter(profile.character)?.englishName}
              onChange={event => setProfile({ ...profile, name: event.target.value })} />
          </label>
          <AssistantModelSelect accountId={accountId} request={request} model={profile.model}
            onChange={model => setProfile(current => current && { ...current, model })} /></>}
          {section !== 'profile' && <><div className="im-assistant-resources">
            <label>
              <span id={`${knowledgeHint}-label`}>知识库</span>
              <AssistantSelect aria-labelledby={`${knowledgeHint}-label`} aria-describedby={knowledgeHint}
                compactLabel={allKnowledge ? '全部知识库' : undefined}
                value={profile.cloudKnowledge ? 'cloud' : profile.knowledgeFolderId ?? ''} onChange={event => {
                  const choice = event.currentTarget.value
                  setProfile({ ...profile, cloudKnowledge: choice === 'cloud',
                    knowledgeFolderId: choice && choice !== 'cloud' ? choice : undefined,
                    shareContactCloudKnowledge: choice === 'cloud' ? profile.shareContactCloudKnowledge : undefined,
                    shareGroupKnowledge: !!choice && (!(profile.cloudKnowledge || profile.knowledgeFolderId) || profile.shareGroupKnowledge !== false) })
              }}>
                <option value="">全部知识库（仅限本人私聊）</option>
                {(cloudKnowledgeAvailable || profile.cloudKnowledge) &&
                  <option value="cloud" disabled={!cloudKnowledgeAvailable}>{cloudKnowledgeDisplayName(primaryAssistantName)}{!cloudKnowledgeAvailable && '（暂不可用）'}</option>}
                {profile.knowledgeFolderId && !selectedLocalFolder &&
                  <option value={profile.knowledgeFolderId} disabled>{folders ? '已选文件夹在本机不可用' : '已选文件夹'}</option>}
                {folders?.map(folder => <option value={folder.id} key={folder.id}>{`${folder.name}（需主人在线）`}</option>)}
              </AssistantSelect>
            </label>
            {!creating && !section && <div className="im-assistant-resource-field">
              <span>记忆</span>
              <button type="button" aria-label="查看与编辑记忆" aria-haspopup="dialog" onClick={() => setShowMemory(true)}>
                <span>查看与编辑</span> <MessagingIcon name="right" />
              </button>
            </div>}
            <AssistantResourceMenu label="技能" title="智能体技能" action="设置技能"
              caption={skillCount ? `已选 ${skillCount} 项` : '设置技能'}>
              <AssistantSkillList skillCatalog={skillCatalog} snapshots={profile.instructionSkills}
                published={published} publish={setPublishSkillIds} accountId={accountId} request={request} selected={profile.skillIds ?? []}
                change={skillIds => setProfile({ ...profile, skillIds })} />
            </AssistantResourceMenu>
            <AssistantPermissionMenu permissions={assistantGroupPermissions(profile)} mentionEnabled={profile.groupMentionEnabled !== false}
              contactChat={assistantId === MESSAGING_ATHENA}
              toggleMention={() => setProfile(current => current && { ...current, groupMentionEnabled: current.groupMentionEnabled === false })}
              knowledgeShared={knowledgeShared} canToggleKnowledge={knowledgeShared || !!selectedLocalFolder || (!!profile.cloudKnowledge && cloudKnowledgeAvailable)}
              toggleKnowledge={() => setProfile(current => current && { ...current, shareGroupKnowledge: current.shareGroupKnowledge !== true })}
              contactKnowledge={{
                enabled: profile.shareContactCloudKnowledge === true,
                available: !!profile.cloudKnowledge && cloudKnowledgeAvailable,
                toggle: () => setProfile(current => current && { ...current, shareContactCloudKnowledge: !current.shareContactCloudKnowledge })
              }}
              togglePermission={key => {
              setProfile(current => {
                if (!current) return current
                const permissions = assistantGroupPermissions(current)
                return { ...current, groupPermissions: { ...permissions, [key]: !permissions[key] } }
              })
            }} />
          </div>
          <p id={knowledgeHint}>{allKnowledge
            ? '仅你与智能体私聊时可查阅全部知识库。联系人私聊和群聊均无法查阅。'
            : knowledgeShared ? '群成员可通过 @ 查询，群聊回复可能引用相关原文。' : '可在群聊权限中允许群成员查阅，群聊回复可能引用相关原文。'}</p>
          {folderError && <div className="im-assistant-model-status" role="status">暂时无法加载知识库
            <button type="button" onClick={() => { setFolderError(false); setFolderAttempt(value => value + 1) }}>重试</button>
          </div>}</>}
          {section !== 'capabilities' && <><label>
            <span>角色设定</span>
            <textarea value={profile.persona} rows={3} maxLength={ATHENA_PERSONA_LIMIT}
              placeholder="例如：作为我的研究助理，先给结论，再列依据。"
              aria-describedby="im-assistant-persona-hint"
              onChange={event => setProfile({ ...profile, persona: event.target.value })} />
          </label>
          <p id="im-assistant-persona-hint">助手优先按这里的设定组织回复。</p></>}
          {section !== 'profile' && (cloudKnowledgeAvailable || profile.groupSharedMemory) && <details>
            <summary>群聊共享记忆</summary>
            <label>
              <span>记忆内容</span>
              <textarea value={profile.groupSharedMemory ?? ''} rows={3} maxLength={ATHENA_GROUP_MEMORY_LIMIT}
                aria-describedby="im-assistant-group-memory-hint"
                onChange={event => setProfile({ ...profile, groupSharedMemory: event.currentTarget.value })} />
            </label>
            <p id="im-assistant-group-memory-hint">用于云端群聊回答，群成员可能在回复中看到这些内容。</p>
          </details>}
        </fieldset>
      </div>
      {error && <p className="im-contact-error" role="alert">{error}</p>}
      <footer>
        {remove && <button className="im-secondary im-assistant-remove" type="button" disabled={saving} onClick={remove}>
          <MessagingIcon name="trash" />删除智能体
        </button>}
        <button className="im-secondary" type="button" disabled={saving} onClick={close}>取消</button>
        <button className="im-primary" type="submit" disabled={saving}>{creating ? saving ? '正在添加…' : '添加' : saving ? '正在保存…' : '保存'}</button>
      </footer>
    </form> : error ? <>
      <p className="im-contact-error" role="alert">{error}</p>
      <footer><button className="im-secondary" type="button" onClick={() => { setError(''); setLoadAttempt(attempt => attempt + 1) }}>重试</button></footer>
    </> : <p className="im-dialog-text" role="status">正在读取设置…</p>}
  </Modal>
}
