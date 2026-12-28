import React, { useState, type FormEvent } from 'react'
import {
  isMessagingAssistant, isMessagingGroupAssistant, ownsRoomAssistant, MESSAGING_GROUP_MEMBER_LIMIT, type MessagingGroupChange, type MessagingPerson, type MessagingRoom
} from '../../shared/messaging'
import { Avatar, IconButton, Modal, PersonRow } from './components'
import { MessagingIcon } from './icons'

const matches = (name: string, query: string) => name.toLowerCase().includes(query.trim().toLowerCase())
const assistantAccess = '群成员可 @ 智能体。配置该智能体的客户端在线时，它会参考本群消息和已选知识库回复。'

function MemberSearch({ query, label, change, autoFocus }: {
  query: string; label: string; change: (query: string) => void; autoFocus?: boolean
}) {
  return <label className="im-search"><MessagingIcon name="search" />
    <input autoFocus={autoFocus} aria-label={label} placeholder={label} value={query} onChange={event => change(event.target.value)} />
  </label>
}

function MemberPicker({ contacts, externalIds, selected, limit, change, autoFocus }: {
  contacts: MessagingPerson[]; externalIds: ReadonlySet<string>; selected: string[]; limit: number; change: (ids: string[]) => void; autoFocus?: boolean
}) {
  const [query, setQuery] = useState('')
  const visible = contacts.filter(contact => matches(contact.name, query))
  const section = (label: string, choices: MessagingPerson[], agents = false) => choices.length > 0 && <section aria-label={label}>
    {agents && <h3 className="im-org-label">{label}</h3>}
    {choices.map(contact => {
      const checked = selected.includes(contact.id)
      return <PersonRow key={contact.id} person={contact} selected={checked}
        detail={externalIds.has(contact.id) ? '跨组织' : undefined}
        disabled={!checked && selected.length >= limit}
        onClick={() => change(checked ? selected.filter(id => id !== contact.id) : [...selected, contact.id])} />
    })}
  </section>
  const hasAssistants = contacts.some(contact => isMessagingAssistant(contact.id))
  const searchLabel = hasAssistants ? '搜索联系人或智能体' : '搜索联系人'
  return <>
    <MemberSearch query={query} change={setQuery} label={searchLabel} autoFocus={autoFocus} />
    <div className="im-dialog-list" aria-label="可选群成员">
      {section('我的智能体', visible.filter(contact => isMessagingAssistant(contact.id)), true)}
      {section('联系人', visible.filter(contact => !isMessagingAssistant(contact.id)))}
      {!visible.length && <p className="im-dialog-text">{query.trim() ? '没有匹配的成员' : '暂无可选成员'}</p>}
    </div>
  </>
}

export function CreateGroupDialog({ contacts, externalIds, create, dismiss, errorText }: {
  contacts: MessagingPerson[]; externalIds: ReadonlySet<string>; create: (name: string, members: string[], assistants: string[]) => Promise<void>;
  dismiss: () => void; errorText: (error: unknown) => string
}) {
  const [name, setName] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const eligible = selected.filter(id => contacts.some(person => person.id === id))
  const limit = MESSAGING_GROUP_MEMBER_LIMIT - 1

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || !name.trim() || !eligible.length) return
    setBusy(true)
    setError('')
    try { await create(name.trim(), eligible.filter(id => !isMessagingAssistant(id)), eligible.filter(isMessagingAssistant)) }
    catch (reason) { setError(errorText(reason)) } finally { setBusy(false) }
  }

  return <Modal name="创建群组" dismiss={() => { if (!busy) dismiss() }}>
    <form className="im-group-form" aria-busy={busy} onSubmit={event => void submit(event)}>
      <label className="im-search"><input autoFocus aria-label="群组名称" placeholder="群组名称" maxLength={120} value={name}
        onChange={event => setName(event.target.value)} /></label>
      {contacts.length > 0 ? <MemberPicker contacts={contacts} externalIds={externalIds} selected={eligible} limit={limit} change={setSelected} />
        : <p className="im-dialog-text">在通讯录添加联系人后即可创建群组。</p>}
      {eligible.some(isMessagingAssistant) && <p className="im-dialog-text">{assistantAccess}</p>}
      {error && <p className="im-group-error" role="alert">{error}</p>}
      <footer>
        <span>已选 {eligible.length} 人 · 最多 {limit} 人</span>
        <button type="button" className="im-secondary" disabled={busy} onClick={dismiss}>取消</button>
        <button type="submit" className="im-primary" disabled={busy || !name.trim() || !eligible.length}>{busy ? '创建中…' : '创建群组'}</button>
      </footer>
    </form>
  </Modal>
}

type GroupView = { type: 'details' | 'rename' | 'invite' | 'leave' } | { type: 'remove'; target: MessagingPerson }
const groupDialogTitles = { details: '群资料', rename: '修改群名', invite: '邀请成员', leave: '退出群组', remove: '移除成员' }

export function GroupDetailsDialog({ room, self, selfImage, people, contacts, assistants, externalIds, online, manage, errorText, dismiss }: {
  room: MessagingRoom; self: MessagingPerson; selfImage?: string; people: MessagingPerson[]; contacts: MessagingPerson[]; assistants: MessagingPerson[];
  externalIds: ReadonlySet<string>; online: boolean;
  manage: (change: MessagingGroupChange) => Promise<void>; errorText: (error: unknown) => string; dismiss: () => void
}) {
  const [view, setView] = useState<GroupView>({ type: 'details' })
  const [query, setQuery] = useState('')
  const [name, setName] = useState(room.name)
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const owner = room.ownerId === self.id
  const canRemove = (id: string) => id !== self.id && (owner || ownsRoomAssistant(room, self.id, id))
  const editable = online && (!!room.ownerId || (view.type === 'remove' && canRemove(view.target.id)))
  const memberIds = new Set(room.memberIds)
  const members = [self, ...people].filter(person => matches(person.name, query))
  const joinedProfiles = new Set(room.assistants?.filter(seat => seat.ownerId === self.id).map(seat => seat.profileId))
  const invitees = [
    ...assistants.filter(person => !joinedProfiles.has(person.id)),
    ...contacts.filter(person => !memberIds.has(person.id))
  ]
  const totalMembers = room.memberIds.length + (room.assistants?.length ?? 0)
  const capacity = Math.max(0, MESSAGING_GROUP_MEMBER_LIMIT - totalMembers)
  const eligible = selected.filter(id => invitees.some(person => person.id === id)).slice(0, capacity)

  function show(next: GroupView) {
    setError('')
    setView(next)
    if (next.type === 'rename') setName(room.name)
    if (next.type === 'invite') setSelected([])
  }

  async function commit(change: MessagingGroupChange) {
    if (busy || !editable) return
    setError('')
    setBusy(true)
    try {
      await manage(change)
      if (change.operation === 'leave') dismiss()
      else show({ type: 'details' })
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setBusy(false)
    }
  }

  const removingAssistant = view.type === 'remove' && isMessagingGroupAssistant(view.target.id) ? view.target : undefined
  return <Modal name={removingAssistant ? '移出智能体' : groupDialogTitles[view.type]} dismiss={() => { if (!busy) dismiss() }}>
    {view.type === 'details' ? <>
      <div className="im-group-heading">
        <Avatar name={room.name} group /><div><strong>{room.name}</strong><small>{totalMembers} 位成员</small></div>
      </div>
      <MemberSearch query={query} change={setQuery} label="搜索群成员" />
      <div className="im-dialog-list" aria-label="群成员">
        {members.map(person => <div key={person.id} className="im-member">
          <Avatar name={person.name} personId={person.id} self={person.id === self.id}
            image={person.id === self.id ? selfImage : undefined}
            athena={isMessagingGroupAssistant(person.id)} character={person.assistantCharacter}
              assistantOwnerId={person.assistantOwnerId} appearance={person.appearance} />
          <span className="im-member-name" title={person.name}>{person.name}</span>
          {person.id === self.id && <small>我</small>}
          {online && isMessagingGroupAssistant(person.id) && canRemove(person.id) &&
            <IconButton icon="trash" className="im-member-remove" label={`将${person.name}移出群聊`}
              onClick={() => show({ type: 'remove', target: person })} />}
          {isMessagingGroupAssistant(person.id) && <small>{ownsRoomAssistant(room, self.id, person.id) ? '我的智能体' : '智能体'}</small>}
          {externalIds.has(person.id) && <small>跨组织</small>}
          {person.id === room.ownerId && <small>群主</small>}
          {online && !isMessagingGroupAssistant(person.id) && canRemove(person.id) &&
            <IconButton icon="close" label={`移除 ${person.name}`} onClick={() => show({ type: 'remove', target: person })} />}
        </div>)}
        {!members.length && <p className="im-dialog-text">没有匹配的群成员</p>}
      </div>
      {room.ownerId && <footer className="im-group-actions">
        <button type="button" className="im-secondary im-group-leave" disabled={!editable} onClick={() => show({ type: 'leave' })}>退出群组</button>
        {owner && <button type="button" className="im-secondary" disabled={!editable}
          onClick={() => show({ type: 'rename' })}>修改群名</button>}
        <button type="button" className="im-primary"
          disabled={!editable || capacity === 0 || !invitees.length} onClick={() => show({ type: 'invite' })}>
          邀请成员
        </button>
      </footer>}
    </> : <form className="im-group-form" aria-busy={busy} onSubmit={event => {
      event.preventDefault()
      if (view.type === 'rename' && name.trim() && name.trim() !== room.name) void commit({ operation: 'rename', name: name.trim() })
      if (view.type === 'invite' && eligible.length) {
        const assistantIds = eligible.filter(isMessagingAssistant)
        void commit({ operation: 'invite', memberIds: eligible.filter(id => !isMessagingAssistant(id)),
          ...(assistantIds.length && { assistantIds }) })
      }
      if (view.type === 'remove') void commit({ operation: 'remove', memberId: view.target.id })
      if (view.type === 'leave') void commit({ operation: 'leave' })
    }}>
      {view.type === 'rename' && <label className="im-search"><input autoFocus aria-label="群组名称" maxLength={120} value={name}
        onChange={event => setName(event.target.value)} /></label>}
      {view.type === 'invite' && <MemberPicker contacts={invitees} externalIds={externalIds} selected={eligible} limit={capacity} change={setSelected} autoFocus />}
      {view.type === 'invite' && eligible.some(isMessagingAssistant) && <p className="im-dialog-text">{assistantAccess}</p>}
      {removingAssistant ? <div className="im-remove-assistant">
        <div className="im-group-heading">
          <Avatar name={removingAssistant.name} athena character={removingAssistant.assistantCharacter}
              assistantOwnerId={removingAssistant.assistantOwnerId} appearance={removingAssistant.appearance} />
          <div><strong title={removingAssistant.name}>{removingAssistant.name}</strong>
            <small title={room.name}>{room.name}</small></div>
        </div>
        <p>移出后，智能体将停止在本群回复，它在本群的定时提醒也会取消。</p>
        <p>智能体设置、其他群聊和历史消息会保留。它的主人可重新邀请它。</p>
      </div> : view.type === 'remove' && <p className="im-dialog-text">将「{view.target.name}」移出群组后，对方将停止接收这个群组的新消息。</p>}
      {view.type === 'leave' && <p className="im-dialog-text">
        退出「{room.name}」后，已保存的消息仍可在本机查看。{owner && room.memberIds.length > 1 && '群主将移交给其他群成员。'}
      </p>}
      {error && <p className="im-group-error" role="alert">{error}</p>}
      <footer>
        {view.type === 'invite' && <span>已选 {eligible.length} 人 · 还可邀请 {capacity} 人</span>}
        <button type="button" className="im-secondary" disabled={busy} onClick={() => show({ type: 'details' })}>{removingAssistant ? '取消' : '返回群资料'}</button>
        <button type="submit" className={`im-primary${view.type === 'leave' || view.type === 'remove' ? ' im-danger' : ''}`}
          disabled={busy || !editable || (view.type === 'rename' && !owner) || (view.type === 'remove' && !canRemove(view.target.id)) ||
            (view.type === 'invite' && !eligible.length) || (view.type === 'rename' && (!name.trim() || name.trim() === room.name))}>
          {busy ? '处理中…' : view.type === 'rename' ? '保存' : view.type === 'invite' ? '确认邀请' : removingAssistant ? '移出群聊' : view.type === 'remove' ? '确认移除' : '确认退出'}
        </button>
      </footer>
    </form>}
  </Modal>
}
