import type { BrowserWindow, IpcMain } from 'electron'
import { isFactoryAppId } from '../shared/navigation-shortcuts'
import { buildFactoryRepository } from './app-factory-build'
import { registerTrustedMainWindowHandler } from './ipc-trust'

type DeploymentRequest = { jobId: string; projectId: string; owner: string; repository: string; revision?: string }

export function registerFactoryDeployments(ipc: IpcMain, getWindow: () => BrowserWindow | undefined,
  getOwner: () => string | null, bundleRoot: string, nodePath: string) {
  const jobs = new Map<string, { projectId: string; abort: AbortController }>()
  registerTrustedMainWindowHandler(ipc, 'app-factory:deploy-cancel', getWindow, (_event, jobId: unknown) => {
    if (typeof jobId === 'string') jobs.get(jobId)?.abort.abort()
  })
  registerTrustedMainWindowHandler(ipc, 'app-factory:deploy', getWindow, async (event, request: DeploymentRequest) => {
    if (!request?.owner || request.owner !== getOwner() || !isFactoryAppId(request.projectId) ||
        typeof request.jobId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(request.jobId)) {
      throw Error('当前应用项目或账户已变化。')
    }
    const { jobId, owner, projectId, repository, revision } = request
    if (jobs.has(jobId) || Array.from(jobs.values()).some(job => job.projectId === projectId)) {
      throw Error('这个应用已有构建在进行。')
    }
    const abort = new AbortController()
    const stop = () => abort.abort()
    const navigate = (details: Electron.Event<Electron.WebContentsDidStartNavigationEventParams>) => {
      if (details.isMainFrame && !details.isSameDocument) stop()
    }
    const contents = event.sender
    jobs.set(jobId, { projectId, abort })
    contents.once('destroyed', stop)
    contents.on('did-start-navigation', navigate)
    try {
      const result = await buildFactoryRepository({
        repository, revision, bundleRoot, nodePath, signal: abort.signal,
        onProgress(line) {
          if (getOwner() !== owner || contents.isDestroyed()) stop()
          if (!abort.signal.aborted) contents.send('app-factory:deploy-progress', jobId, line.slice(-2000))
        }
      })
      abort.signal.throwIfAborted()
      if (getOwner() !== owner) throw Error('部署期间账户已切换。')
      return result
    } finally {
      contents.removeListener('destroyed', stop)
      contents.removeListener('did-start-navigation', navigate)
      jobs.delete(jobId)
    }
  })
}
