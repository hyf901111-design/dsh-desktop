import { randomUUID } from 'node:crypto'
import type { BrowserWindow } from 'electron'
import type { ScheduledDeck, TheaterCommand, TheaterResult } from '../shared/agent-theater'
import type { TheaterScope } from './theater-talks'
import type { AccountService } from './account-service'

type Access = {
  window(): BrowserWindow | undefined | null
  account: Pick<AccountService, 'authenticated' | 'accountId' | 'generation' | 'subscribeSessionChanged'>
  profile(): string | null
  scope(profile: string, sessionId: string): TheaterScope | undefined
}

export function agentTheaterClient(access: Access) {
  const pending = new Map<string, (result: TheaterResult) => void>()
  const { account } = access
  async function dispatch(owner: string, org: string | undefined, signal: AbortSignal, deck?: ScheduledDeck) {
    signal.throwIfAborted()
    const win = access.window()
    const profile = access.profile()
    const generation = account.generation
    const current = () => account.authenticated && account.accountId === owner && generation === account.generation &&
      win === access.window() && !win?.isDestroyed() && profile === access.profile()
    if (!win || !profile || !current()) throw Error('请先在客户端登录并打开主窗口。')
    const contents = win.webContents
    const id = randomUUID()
    const command: TheaterCommand = deck ? { id, profile, org, action:'present', deck } : { id, profile, org, action:'enter' }
    const deadline = deck ? signal : AbortSignal.any([signal, AbortSignal.timeout(45_000)])
    let unsubscribe: (() => void) | undefined
    const stop = () => {
      if (!contents.isDestroyed()) contents.send('athena:theater', { id, profile, action: 'stop' })
      pending.get(id)?.({ id, ok:false, error: deadline.reason?.name === 'TimeoutError' ? '进入方达剧院超时。' : '演讲已停止或客户端已切换。' })
    }
    const navigating = (_event: unknown, _url: string, inPlace: boolean, mainFrame: boolean) => {
      if (mainFrame && !inPlace) stop()
    }
    try {
      if (win.isMinimized()) win.restore()
      if (!win.isVisible()) win.show()
      const result = await new Promise<TheaterResult>(resolve => {
        pending.set(id, resolve)
        deadline.addEventListener('abort', stop, { once: true })
        contents.once('destroyed', stop)
        contents.once('render-process-gone', stop)
        contents.on('did-start-navigation', navigating)
        unsubscribe = account.subscribeSessionChanged(() => { if (!current()) stop() })
        if (deadline.aborted || !current()) return stop()
        contents.send('athena:theater', command)
      })
      signal.throwIfAborted()
      if (!current()) throw Error('账号或窗口已切换，演讲已中止。')
      if (result.ok !== true || typeof result.sessionId !== 'string')
        throw Error(typeof result.error === 'string' && result.error ? result.error.slice(0, 240) : '无法确认剧院操作结果。')
      // The sandbox cannot choose a room/organization for the account.
      const scope = access.scope(profile, result.sessionId)
      if (!scope || scope.generation !== generation || scope.org.startsWith('private:') || org && org !== scope.org)
        throw Error('尚未进入指定组织的共享剧院。')
      if (deck && result.pages !== deck.pages) throw Error('未收到所有页面的朗读完成回执。')
      return scope
    } finally {
      pending.delete(id)
      deadline.removeEventListener('abort', stop)
      contents.removeListener('destroyed', stop)
      contents.removeListener('render-process-gone', stop)
      contents.removeListener('did-start-navigation', navigating)
      unsubscribe?.()
    }
  }
  return {
    result(value: TheaterResult) {
      if (typeof value?.id === 'string') pending.get(value.id)?.(value)
    },
    enter: (owner: string, org: string | undefined, signal: AbortSignal) => dispatch(owner, org, signal),
    async present(owner: string, org: string, deck: ScheduledDeck, signal: AbortSignal) {
      await dispatch(owner, org, signal, deck)
      return { pages: deck.pages }
    },
  }
}
