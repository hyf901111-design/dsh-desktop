import { commandInterface } from '../../src/preload/command-interface'
import { watchCommandInput } from '../../src/preload/command-pointer'
import { runClientControl } from '../../src/preload/command-navigation'
import { WorkspaceSurfaceHost } from '../../src/preload/workspace-surface-host'
import type { InterfaceRequest } from '../../src/shared/command-interface'

const observer = commandInterface(document, new WorkspaceSurfaceHost(document))
const input = watchCommandInput(document)
document.querySelector('#sidebar')!.setAttribute('data-dsh-sidebar-root', '')
Object.assign(window, {
  async inspect(request: InterfaceRequest) {
    return observer.inspect(request, new AbortController().signal)
  },
  async gotoUsage(page: 'quick' | 'usage' | 'close') {
    const task = new AbortController()
    if (!input.begin(task)) return false
    try {
      return await runClientControl(document, { kind: 'explore', page }, task.signal, async () => {
        throw Error('unexpected app')
      })
    } finally {
      input.end(task)
    }
  },
})
