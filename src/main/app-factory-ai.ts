import type { BrowserWindow, IpcMain } from 'electron'
import { isFactoryAppId } from '../shared/navigation-shortcuts'
import { validFactoryAiPrompt, type FactoryAiProject, type FactoryAiRequest } from '../shared/app-factory-ai'
import type { AccountService } from './account-service'
import { registerTrustedMainWindowHandler } from './ipc-trust'

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

export function registerFactoryAi(
  ipc: IpcMain, window: () => BrowserWindow | undefined, account: () => AccountService | undefined,
  canUseProject: (project: FactoryAiProject) => boolean
) {
  let active: { id: string; controller: AbortController } | undefined
  registerTrustedMainWindowHandler(ipc, 'app-factory:ai-cancel', window, (_, id: unknown) => {
    if (active?.id === id) active?.controller.abort()
  })
  registerTrustedMainWindowHandler(ipc, 'app-factory:ai-complete', window, async (event, request: FactoryAiRequest) => {
    if (typeof request?.jobId !== 'string' || !uuid.test(request.jobId) || !isFactoryAppId(request.projectId) ||
        typeof request.owner !== 'string' || (request.releaseId !== undefined &&
        (typeof request.releaseId !== 'string' || !uuid.test(request.releaseId))) || !validFactoryAiPrompt(request.prompt))
      throw Error('应用的 AI 请求无效。')
    const service = account()
    if (!service?.accountId) throw Error('请登录 EWork 后使用应用的 AI 功能。')
    if (!canUseProject(request)) throw Error('应用或账号已切换，请重新打开应用。')
    if (active) throw Error('已有应用 AI 请求正在处理。')
    const controller = new AbortController()
    const pending = { id: request.jobId, controller }
    const abort = () => controller.abort()
    const navigate = (details: Electron.Event<Electron.WebContentsDidStartNavigationEventParams>) => {
      if (details.isMainFrame && !details.isSameDocument) abort()
    }
    const unsubscribe = service.subscribeSessionChanged(abort)
    const contents = event.sender
    active = pending
    contents.once('destroyed', abort)
    contents.on('did-start-navigation', navigate)
    try {
      const model = await service.factoryAiModel(controller.signal)
      controller.signal.throwIfAborted()
      if (!canUseProject(request)) throw Error('应用或账号已切换，请重新打开应用。')
      return await service.completeFactoryAi(request.prompt, model, controller.signal)
    } finally {
      contents.removeListener('destroyed', abort)
      contents.removeListener('did-start-navigation', navigate)
      unsubscribe()
      if (active === pending) active = undefined
    }
  })
}
