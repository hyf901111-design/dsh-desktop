import type { TheaterCommand, TheaterResult } from '../../shared/agent-theater'
import type { ProjectionItem } from '../../../packages/digital-efund/src/projection-link'

type Office = {
  profile: string
  active(): boolean
  session(): string
  ready(): boolean
  sharedStage(org?: string): boolean
  register(deck: Extract<TheaterCommand, { action: 'present' }>['deck']): ProjectionItem
  send(data: { id: string; action: TheaterCommand['action']; org?: string; item?: ProjectionItem }): void
}
type Scene = Office & { run(command: TheaterCommand, signal: AbortSignal): Promise<TheaterResult> }

// Only the isolated preload owns this binding. The embedded app gets a one-use
// projection key, never a document ID or a way to start a reservation.
let scene: Scene | undefined
export function bindTheaterScene(office: Office) {
  let pending: { id: string; playing: boolean; finish(result?: TheaterResult): void } | undefined
  const binding: Scene = {
    ...office,
    async run(command, signal) {
      signal.throwIfAborted()
      if (pending || !office.active() || !office.session()) throw Error('小镇场景正在切换。')
      const { id, action, org } = command
      const sessionId = office.session()
      let item: ProjectionItem | undefined
      if (command.action === 'present') {
        if (!office.sharedStage(org)) throw Error('讲台不可用或已离开指定剧院。')
        item = office.register(command.deck)
      }
      return new Promise<TheaterResult>((resolve, reject) => {
        const stop = () => pending?.finish()
        function finish(result?: TheaterResult) {
          if (pending?.id !== id) return
          pending = undefined
          signal.removeEventListener('abort', stop)
          if (!result) {
            office.send({ id, action: 'stop' })
            return reject(Error('演讲操作已停止。'))
          }
          if (result.ok !== true) return reject(Error(result.error || '剧院操作未完成。'))
          if (!office.active() || office.session() !== sessionId || !office.sharedStage(org))
            return reject(Error('未能确认共享剧院会话。'))
          resolve({ id, ok: true, sessionId, pages: result.pages })
        }
        pending = { id, finish, playing: action === 'present' }
        signal.addEventListener('abort', stop, { once: true })
        office.send({ id, action, org, item })
      })
    },
  }
  scene = binding
  return {
    result(result: TheaterResult) { if (pending && pending.id === result.id) pending.finish(result) },
    leave() { if (pending?.playing) pending.finish() },
    reset() { pending?.finish() },
    dispose() { if (scene === binding) scene = undefined; pending?.finish() },
  }
}

export function theaterCommands(profile: () => string | null, open: (signal: AbortSignal) => Promise<unknown>,
  reply: (value: TheaterResult) => void) {
  const running = new Map<string, AbortController>()
  return async (command: TheaterCommand) => {
    const { id, action } = command
    if (action === 'stop') { running.get(id)?.abort(); return }
    if (running.has(id)) return
    const controller = new AbortController()
    const { signal } = controller
    running.set(id, controller)
    try {
      const verify = () => {
        signal.throwIfAborted()
        if (!command.profile || command.profile !== profile()) throw Error('客户端账号已切换。')
      }
      verify()
      if (action === 'enter' && !scene?.active()) await open(signal)
      const end = Date.now() + 20_000
      while (!scene?.active() || !scene.ready() || !scene.session()) {
        verify()
        if (action !== 'enter' || Date.now() >= end) throw Error('小镇未就绪，请确认客户端已打开且支持剧院放映。')
        await new Promise(resolve => setTimeout(resolve, 50))
      }
      verify()
      if (scene.profile !== command.profile) throw Error('请使用当前账号重新进入小镇。')
      const result = await scene.run(command, signal)
      verify()
      reply(result)
    } catch (error) {
      if (!signal.aborted) reply({ id, ok: false, error: error instanceof Error ? error.message : '剧院操作未完成。' })
    } finally { running.delete(id) }
  }
}
