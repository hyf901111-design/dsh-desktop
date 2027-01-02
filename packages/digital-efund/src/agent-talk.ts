import type { ProjectionItem } from './projection-link'

export type TalkEntry = { org?: string; signal: AbortSignal }
type Command = { id: string; action: 'enter' | 'present' | 'stop'; org?: string; item?: ProjectionItem }
type Actions = {
  enter(org: string | undefined, signal: AbortSignal): Promise<void>
  present(item: ProjectionItem, org: string | undefined, signal: AbortSignal): Promise<number>
}

export function waitForTalk(check: () => boolean, signal: AbortSignal, timeout: number, message: string) {
  return new Promise<void>((resolve, reject) => {
    const deadline = performance.now() + timeout
    let timer: number
    const done = (error?: unknown) => {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      if (error) reject(error)
      else resolve()
    }
    const cancel = () => done(signal.reason)
    const step = () => {
      try {
        signal.throwIfAborted()
        if (check()) return done()
        if (performance.now() >= deadline) return done(Error(message))
        timer = window.setTimeout(step, 40)
      } catch (error) { done(error) }
    }
    signal.addEventListener('abort', cancel, { once: true })
    step()
  })
}

// The host owns the catalogue and registers an opaque key for the selected
// deck. This channel never looks up titles, session IDs or local files.
export function bindAgentTalk(signal: AbortSignal, actions: Actions) {
  let current: { id: string; controller: AbortController } | undefined
  const cancel = () => current?.controller.abort(Error('演讲已取消。'))
  const reply = (id: string, ok: boolean, error?: string, pages?: number) =>
    window.dispatchEvent(new CustomEvent('odyssey:agent-talk-result', { detail: { id, ok, error, pages } }))
  window.addEventListener('odyssey:office-session', cancel, { signal })
  signal.addEventListener('abort', cancel, { once: true })
  window.addEventListener('odyssey:agent-talk', async event => {
    const data = (event as CustomEvent<Command>).detail
    if (!data || typeof data.id !== 'string' || !data.id.trim()) return
    const { id, action, org, item } = data
    if (action === 'stop') {
      if (current?.id === id) cancel()
      return
    }
    if (current) {
      if (current.id !== id) reply(id, false, '已有演讲操作正在进行。')
      return
    }
    const controller = new AbortController()
    current = { id, controller }
    let pages: number | undefined, error: string | undefined
    try {
      if (org !== undefined && (typeof org !== 'string' || !org.trim())) throw Error('请指定有效的剧院组织。')
      if (document.hidden) throw Error('请先回到小镇。')
      if (action === 'enter') await actions.enter(org, controller.signal)
      else if (action === 'present' && item && typeof item.key === 'string' && item.key.trim() && typeof item.title === 'string')
        pages = await actions.present(item, org, controller.signal)
      else throw Error('请先选择可播放的演示文稿。')
      controller.signal.throwIfAborted()
    } catch (err) {
      const cause = controller.signal.aborted ? controller.signal.reason : err
      error = (cause instanceof Error && cause.message) || '演讲未完成。'
    } finally {
      current = undefined
      reply(id, !error, error, pages)
    }
  }, { signal })
  window.dispatchEvent(new Event('odyssey:agent-talk-ready'))
}
