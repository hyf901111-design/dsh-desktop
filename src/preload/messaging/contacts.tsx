import React, { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { pinyin } from 'pinyin-pro'
import type { AthenaIdentity } from '../../shared/athena-profile'
import { isMessagingPublicId, type MessagingContactMatch, type MessagingPerson } from '../../shared/messaging'
import { Avatar, IconButton, Modal, PersonRow } from './components'
import { MessagingIcon } from './icons'

const contactOrder = new Intl.Collator('en', { sensitivity: 'base', numeric: true })

function contactGroups(people: MessagingPerson[]) {
  const rows = people.map(person => {
    const phonetic = pinyin(person.name.trim(), { toneType: 'none', surname: 'head', nonZh: 'consecutive' })
      .normalize('NFD').replace(/\p{M}/gu, '')
    const initial = /^[a-z]/i.test(phonetic) ? phonetic[0]!.toUpperCase() : '#'
    const order = initial === '#' ? 26 : initial.charCodeAt(0) - 65
    return { person, phonetic, initial, order }
  }).sort((left, right) => left.order - right.order || contactOrder.compare(left.phonetic, right.phonetic))
  const groups = new Map<string, MessagingPerson[]>()
  for (const { initial, person } of rows) {
    const group = groups.get(initial)
    if (group) group.push(person)
    else groups.set(initial, [person])
  }
  return groups
}

export function OrganizationContacts({ name, people, expanded = true, toggle, open, contactAssistants, openAssistant }: {
  name: string; people: MessagingPerson[]; expanded?: boolean; toggle?: () => void; open: (id: string) => void
  contactAssistants: ReadonlyMap<string, AthenaIdentity>; openAssistant: (id: string) => void
}) {
  const membersId = useId()
  return <section className="im-organization-contacts" aria-label={name}>
    <h3 className="im-org-label" title={name}>
      {toggle ? <button type="button" className="im-org-toggle" aria-controls={membersId} aria-expanded={expanded} onClick={toggle}>
        <span>{name}</span><MessagingIcon name="right" />
      </button> : <span>{name}</span>}
    </h3>
    <div id={membersId} className="im-organized-members" hidden={!expanded}>
      {expanded && [...contactGroups(people)].map(([letter, members]) => <div className="im-contact-letter-group" key={letter}>
        <h4 className="im-contact-letter">{letter}</h4>
        {members.map(person => {
          const identity = contactAssistants.get(person.id)
          return <PersonRow key={person.id} person={person} onClick={() => open(person.id)}
            assistant={identity && { identity, open: () => openAssistant(person.id) }} />
        })}
      </div>)}
    </div>
  </section>
}

export function SidebarAddMenu({ disabled, canCreate, create, add, createAssistant }: {
  disabled: boolean; canCreate: boolean; create: () => void; add: () => void; createAssistant?: () => void
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const id = useId()

  useLayoutEffect(() => {
    if (!open || !root.current || !menu.current) return
    const anchor = root.current
    const panel = menu.current
    const doc = anchor.ownerDocument
    const win = doc.defaultView!
    const position = () => {
      const { right, bottom } = anchor.getBoundingClientRect()
      panel.style.left = `${Math.max(5, right - panel.offsetWidth)}px`
      panel.style.top = `${bottom + 5}px`
    }
    panel.setAttribute('popover', 'manual')
    panel.showPopover()
    position()
    win.addEventListener('resize', position)
    doc.addEventListener('scroll', position, true)
    return () => {
      win.removeEventListener('resize', position)
      doc.removeEventListener('scroll', position, true)
    }
  }, [open])

  useEffect(() => {
    const node = root.current
    if (!open || !node) return
    node.querySelector<HTMLButtonElement>('[role=menuitem]:not(:disabled)')?.focus({ preventScroll: true })
    const dismissOutside = (event: PointerEvent) => {
      if (!event.composedPath().includes(node)) setOpen(false)
    }
    node.ownerDocument.addEventListener('pointerdown', dismissOutside, true)
    return () => node.ownerDocument.removeEventListener('pointerdown', dismissOutside, true)
  }, [open])

  function choose(action: () => void) {
    root.current?.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')?.focus({ preventScroll: true })
    setOpen(false)
    action()
  }

  return <div className="im-sidebar-add" ref={root} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }} onKeyDown={event => {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      event.currentTarget.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')?.focus({ preventScroll: true })
      setOpen(false)
    }
    if (disabled || !['ArrowDown', 'ArrowUp'].includes(event.key)) return
    event.preventDefault()
    if (!open) { setOpen(true); return }
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=menuitem]:not(:disabled)')]
    const selected = items.findIndex(item => item === event.target)
    const next = selected + (event.key === 'ArrowDown' ? 1 : -1)
    items[(next + items.length) % items.length]?.focus()
  }}>
    <IconButton icon="plus" label="会话操作" aria-haspopup="menu" aria-expanded={open}
      aria-controls={open ? id : undefined} disabled={disabled} onClick={() => setOpen(value => !value)} />
    {open && <div className="im-context im-add-menu" ref={menu} id={id} role="menu" aria-label="会话操作">
      <button type="button" role="menuitem" disabled={!canCreate} onClick={() => choose(create)}><MessagingIcon name="people" />创建群组</button>
      <button type="button" role="menuitem" onClick={() => choose(add)}><MessagingIcon name="personAdd" />添加联系人</button>
      {createAssistant && <button type="button" role="menuitem" onClick={() => choose(createAssistant)}><MessagingIcon name="robot" />创建智能体</button>}
    </div>}
  </div>
}

export function AddContactDialog({ request, errorText, added, dismiss }: {
  request: (publicId: string, contactId?: string) => Promise<MessagingContactMatch>
  errorText: (error: unknown) => string
  added: (person: MessagingPerson) => void
  dismiss: () => void
}) {
  const [value, setValue] = useState('')
  const [match, setMatch] = useState<MessagingContactMatch>()
  const [pending, setPending] = useState<'lookup' | 'add'>()
  const [error, setError] = useState('')
  const helpId = useId()
  const publicId = value.trim()
  const hasValidId = isMessagingPublicId(publicId)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !hasValidId || match?.added) return
    const confirming = !!match
    setPending(confirming ? 'add' : 'lookup')
    setError('')
    try {
      const result = await request(publicId, match?.contact.id)
      if (confirming) added(result.contact)
      else setMatch(result)
    } catch (error) {
      if (confirming) setMatch(undefined)
      setError(errorText(error))
    } finally {
      setPending(undefined)
    }
  }

  return <Modal name="添加联系人" dismiss={() => { if (pending !== 'add') dismiss() }}>
    <form className="im-add-contact-form" aria-busy={!!pending} onSubmit={event => void submit(event)}>
      <label className="im-search">
        <input autoFocus type="text" inputMode="numeric" maxLength={24} autoComplete="off" aria-label="用户 ID"
          aria-describedby={helpId} placeholder="输入 10 位用户 ID" value={value} readOnly={!!pending}
          onChange={event => { setValue(event.target.value); setMatch(undefined); setError('') }} />
      </label>
      <p id={helpId} className="im-dialog-text">可从对方的「探索」菜单复制用户 ID。</p>
      {error && <p className="im-contact-error" role="alert">{error}</p>}
      {match && <div className="im-contact-match" role="status">
        <Avatar name={match.contact.name} />
        <span><strong>{match.contact.name}</strong><small>{match.external && '跨组织 · '}用户 ID {publicId}</small></span>
      </div>}
      <footer>
        <button type="button" className="im-secondary" disabled={pending === 'add'} onClick={dismiss}>取消</button>
        <button type="submit" className="im-primary" disabled={!hasValidId || !!pending || match?.added}>
          {pending === 'lookup' ? '查找中…' : pending === 'add' ? '添加中…' : match?.added ? '已添加' : match ? '添加' : '查找'}
        </button>
      </footer>
    </form>
  </Modal>
}
