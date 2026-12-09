import { GenericProvider } from 'electron-updater/out/providers/GenericProvider.js'
import type { GenericServerOptions, UpdateInfo } from 'builder-util-runtime'
import type { AppUpdater } from 'electron-updater'
import type { ProviderRuntimeOptions } from 'electron-updater/out/providers/Provider.js'
import {
  verifyPreviewUpdateManifest,
  windowsPreviewManifestLimit,
  windowsPreviewManifestPath
} from '../../../scripts/lib/windows-preview-update.mjs'

type PreviewProviderOptions = GenericServerOptions & { publicKey: string }

export class WindowsPreviewProvider extends GenericProvider {
  constructor(
    private readonly preview: PreviewProviderOptions,
    updater: AppUpdater,
    options: ProviderRuntimeOptions
  ) {
    super(preview, updater, { ...options, isUseMultipleRangeRequest: false })
  }

  override async getLatestVersion(): Promise<UpdateInfo> {
    const endpoint = new URL(windowsPreviewManifestPath, this.preview.url)
    const response = await fetch(endpoint, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(25_000) })
    if (!response.ok || !response.body) throw Error(`Windows 预览更新清单读取失败（HTTP ${response.status}）。`)
    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > windowsPreviewManifestLimit) throw Error('Windows 预览更新清单过大。')
        chunks.push(value)
      }
    } finally {
      await reader.cancel()
    }
    return verifyPreviewUpdateManifest(Buffer.concat(chunks).toString('utf8'), this.preview.publicKey)
  }
}
