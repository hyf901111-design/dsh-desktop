import type { Identity } from '../../../packages/digital-efund/src/identity'

// Only the trusted client mounts this host. Moving or replacing a right tab
// must not restart the private thread, copy its draft, or expose it to the map.
type Conversation = {
  accountId: string
  peer: Identity
  target: HTMLElement
  dismiss(): void
}
type Dock = { conversation: Conversation; visible: boolean }

export function createCommunityChat(doc: Document) {
  let current: Dock | undefined
  const listeners = new Set<() => void>()
  function publish(next?: Dock) {
    current = next
    listeners.forEach((update) => update())
  }
  return {
    getSnapshot: () => current,
    subscribe(update: () => void) {
      listeners.add(update)
      return () => {
        listeners.delete(update)
      }
    },
    open(accountId: string, peer: Identity, dismiss: () => void) {
      current?.conversation.dismiss()
      const target = doc.createElement('section')
      target.className = 'im-workspace im-community-chat'
      target.setAttribute('aria-label', '与' + peer.name + '的对话')
      const conversation = { accountId, peer, target, dismiss }
      publish({ conversation, visible: false })
      return {
        attach(panel: HTMLElement | undefined, dark: boolean) {
          if (current?.conversation !== conversation) return
          target.dataset.dark = String(dark)
          if (!panel) target.remove()
          else if (target.parentElement !== panel) panel.append(target)
          const visible =
            !!panel && panel.dataset.researchActive !== 'false' && !!panel.clientWidth && !!panel.clientHeight
          if (current.visible !== visible) publish({ conversation, visible })
        },
        focus() {
          target.querySelector<HTMLTextAreaElement>('.im-composer textarea')?.focus({ preventScroll: true })
        },
        dispose() {
          target.remove()
          if (current?.conversation === conversation) publish()
        },
      }
    },
  }
}

export type CommunityChat = ReturnType<typeof createCommunityChat>
