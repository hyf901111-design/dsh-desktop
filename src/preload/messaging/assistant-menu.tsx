import React, { useId, useLayoutEffect, useRef, useState } from 'react'
import { MessagingIcon } from './icons'

// All four settings menus share the same top layer, anchoring and light dismissal.
function useAssistantMenu() {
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
    const row = button.closest('.im-twin-settings .im-assistant-resources > .im-assistant-resource-field')
    const fields = button.closest('.im-assistant-settings-fields')
    const footer = button.closest('form')?.querySelector('footer')
    const edge = 8
    const gap = 6
    button.setAttribute('popovertarget', id)
    panel.popover = 'auto'

    const position = () => {
      if (!panel.matches(':popover-open')) return
      const anchor = button.getBoundingClientRect()
      const { top, bottom } = row?.getBoundingClientRect() ?? anchor
      const viewport = fields?.getBoundingClientRect()
      if (viewport && (top >= viewport.bottom || bottom <= viewport.top)) {
        panel.hidePopover()
        return
      }
      const below = bottom + gap
      const roomAbove = top - gap - edge
      // Leave the dialog's primary actions clear whenever there is room.
      const footerTop = footer?.getBoundingClientRect().top ?? win.innerHeight
      const free = Math.min(footerTop, win.innerHeight) - edge - below
      const roomBelow = Math.max(roomAbove, free) >= 180 ? free : win.innerHeight - edge - below
      panel.style.maxHeight = Math.max(80, Math.min(420, Math.max(roomAbove, roomBelow))) + 'px'
      const up = panel.offsetHeight > roomBelow && roomAbove >= roomBelow
      const maxLeft = win.innerWidth - edge - panel.offsetWidth
      panel.style.left = `${Math.max(edge, Math.min(maxLeft, anchor.right - panel.offsetWidth))}px`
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
    resize.observe(row ?? button)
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

  const close = () => {
    if (menu.current?.matches(':popover-open')) menu.current.hidePopover()
    trigger.current?.focus({ preventScroll: true })
  }
  return { trigger, menu, id, open, close }
}

export function AssistantResourceMenu({ label, title, action, caption, children, icon }: {
  icon?: 'skills' | 'permissions'
  label: string; title: string; action: string; caption: string; children: React.ReactNode
}) {
  const { trigger, menu, id, open, close } = useAssistantMenu()

  return <div className="im-assistant-resource-field" onKeyDown={event => {
    if (event.key !== 'Escape' || !menu.current?.matches(':popover-open')) return
    event.preventDefault()
    event.stopPropagation()
    close()
  }}>
    <span>{icon && <MessagingIcon name={icon} />}{label}</span>
    <button type="button" ref={trigger} aria-label={action} aria-description={caption} aria-expanded={open} aria-controls={id}>
      <span>{caption}</span> <MessagingIcon name="chevron" />
    </button>
    <div ref={menu} id={id} className="im-group-permissions" role="group" aria-label={title}>
      {open && children}
    </div>
  </div>
}

export type AssistantChoice = {
  value: string
  label: string
  group?: string
  note?: string
  disabled?: boolean
}

function choiceName(item: AssistantChoice) {
  return item.note ? `${item.label}（${item.note}）` : item.label
}

export function AssistantSelect({ label, icon, description, value, choices, onChange }: {
  label: string; icon?: 'library'; description?: string
  value: string; choices: AssistantChoice[]; onChange(value: string): void
}) {
  const { trigger, menu, id, open, close } = useAssistantMenu()
  const [highlight, setHighlight] = useState<string>()
  const prefix = useRef({ text: '', at: 0 })
  const keyboard = useRef(true)
  const current = choices.find(item => item.value === value)
  const enabled = choices.filter(item => !item.disabled)
  const active = enabled.find(item => item.value === highlight) ?? enabled.find(item => item.value === value) ?? enabled[0]
  const activeId = active && `${id}-${choices.indexOf(active)}`
  useLayoutEffect(() => {
    if (!open) {
      setHighlight(undefined)
      prefix.current.text = ''
      keyboard.current = true
    } else if (keyboard.current) {
      menu.current?.querySelector('[data-active=true]')?.scrollIntoView({ block: 'nearest' })
    }
  }, [open, activeId, menu])

  const select = (item: AssistantChoice) => {
    if (item.disabled) return
    close()
    // Reselecting the same library must not reset its sharing permissions.
    if (item.value !== value) onChange(item.value)
  }
  const navigate = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey) return
    const panel = menu.current
    if (!panel) return
    const visible = panel.matches(':popover-open')
    if (event.key === 'Tab') {
      if (visible) panel.hidePopover()
      return
    }
    const index = active ? enabled.indexOf(active) : -1
    let next: AssistantChoice | undefined
    switch (event.key) {
      case 'Escape':
        if (!visible) return
        close()
        break
      case 'Enter':
      case ' ':
        if (!visible) return // The button opens its popover natively.
        if (active) select(active)
        break
      case 'ArrowUp':
      case 'ArrowDown':
        next = visible && enabled.length ? enabled[(index + (event.key === 'ArrowUp' ? -1 : 1) + enabled.length) % enabled.length] : active
        break
      case 'Home': next = enabled[0]; break
      case 'End': next = enabled.at(-1); break
      default: {
        if (event.key.length !== 1 || event.altKey) return
        const now = Date.now()
        const text = (now - prefix.current.at < 700 ? prefix.current.text : '') + event.key.toLocaleLowerCase()
        prefix.current = { text, at: now }
        next = enabled.find(item => item.label.toLocaleLowerCase().startsWith(text))
      }
    }
    event.preventDefault()
    event.stopPropagation()
    if (next) {
      keyboard.current = true
      setHighlight(next.value)
      if (!visible) panel.showPopover()
    }
  }

  return <div className="im-assistant-resource-field im-assistant-select">
    <span>{icon && <MessagingIcon name={icon} />}{label}</span>
    <button type="button" role="combobox" ref={trigger} aria-label={label} aria-describedby={description}
      value={value} title={current && choiceName(current)} aria-controls={id} aria-expanded={open}
      aria-haspopup="listbox" aria-activedescendant={open ? activeId : undefined} onKeyDown={navigate}>
      <span className="im-assistant-select-caption">{current?.label}</span>
      <MessagingIcon name="chevron" />
    </button>
    <div ref={menu} id={id} className="im-group-permissions im-assistant-listbox" role="listbox" aria-label={label}>
      {open && choices.map((item, index) => <React.Fragment key={item.value}>
        {item.group && item.group !== choices[index - 1]?.group && <div className="im-assistant-option-group">{item.group}</div>}
        <div role="option" id={`${id}-${index}`} aria-label={choiceName(item)} aria-selected={value === item.value}
          aria-disabled={item.disabled} data-active={active === item}
          onPointerMove={() => { if (!item.disabled) { keyboard.current = false; setHighlight(item.value) } }}
          onMouseDown={event => event.preventDefault()} onClick={() => select(item)}>
          <span>{item.label}</span>
          {item.note && <small>{item.note}</small>}
          {item.value === value && <MessagingIcon name="check" />}
        </div>
      </React.Fragment>)}
    </div>
  </div>
}
