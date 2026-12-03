import type { IpcRenderer } from 'electron'
import type { CustomWallpaperStorage } from '../shared/custom-home-wallpaper'

export function customWallpaperBridge(ipc: Pick<IpcRenderer, 'invoke'>): CustomWallpaperStorage {
  const call = (action: string, ...args: unknown[]) => ipc.invoke('desktop-custom-wallpaper:' + action, ...args)
  return {
    list: () => call('list'),
    read: id => call('read', id),
    save: input => call('save', input),
    remove: id => call('remove', id),
    async generate(input, signal) {
      signal.throwIfAborted()
      const id = 'custom-' + crypto.randomUUID()
      const cancel = () => { void call('cancel', id).catch(() => {}) }
      signal.addEventListener('abort', cancel, { once: true })
      try {
        const result = await call('generate', id, input)
        signal.throwIfAborted()
        if (typeof result?.image !== 'string') throw Error(result?.error ?? '壁纸生成失败，请稍后重试。')
        return result.image
      } finally { signal.removeEventListener('abort', cancel) }
    }
  }
}
