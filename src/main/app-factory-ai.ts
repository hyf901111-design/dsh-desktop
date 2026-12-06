import { dialog, type BrowserWindow, type IpcMain } from 'electron'
import { isFactoryAppId } from '../shared/navigation-shortcuts'
import { validFactoryAiPrompt, type FactoryAiProject, type FactoryAiRequest } from '../shared/app-factory-ai'
import type { AccountService } from './account-service'
import { registerTrustedMainWindowHandler } from './ipc-trust'

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

export function registerFactoryAi(
  ipc: IpcMain, window: () => BrowserWindow | undefined, account: () => AccountService | undefined,
  projectName: (project: FactoryAiProject) => string | undefined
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
    const name = projectName(request)
    if (name === undefined) throw Error('应用或账号已切换，请重新打开应用。')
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
      const host = window()
      if (!host || host.isDestroyed()) throw Error('应用已关闭。')
      const { response } = await dialog.showMessageBox(host, {
        type: 'question',
        title: '应用请求使用 AI',
        message: `允许「${name || '未命名应用'}」调用 ${model.name}？`,
        detail: `本次会将应用提交的文本发送给 EWork 托管模型，并使用当前登录账号的额度。\n\n${request.prompt.slice(0, 360)}${request.prompt.length > 360 ? '…' : ''}`,
        buttons: ['允许本次', '取消'], cancelId: 1, defaultId: 1, signal: controller.signal
      })
      controller.signal.throwIfAborted()
      if (response !== 0) throw Error('已取消本次 AI 调用。')
      if (projectName(request) === undefined) throw Error('应用或账号已切换，请重新打开应用。')
      return await service.completeFactoryAi(request.prompt, model, controller.signal)
    } finally {
      contents.removeListener('destroyed', abort)
      contents.removeListener('did-start-navigation', navigate)
      unsubscribe()
      if (active === pending) active = undefined
    }
  })
}
