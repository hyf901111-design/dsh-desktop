import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { UpdateInfo } from 'builder-util-runtime'
import type { DownloadUpdateOptions } from 'electron-updater/out/AppUpdater.js'
import { NsisUpdater } from 'electron-updater/out/NsisUpdater.js'
import type { Provider } from 'electron-updater/out/providers/Provider.js'
import type { ResolvedUpdateFileInfo } from 'electron-updater/out/types.js'

const sdkBlockmap = 'current.blockmap'

function boundBlockmap(cache: string, version: string): string {
  return join(cache, `preview-blockmap-${encodeURIComponent(version)}.json`)
}

async function recoverBlockmap(cache: string, version: string, installer: string, options: DownloadUpdateOptions): Promise<Buffer | undefined> {
  try {
    const { sha512, blockmap } = JSON.parse(await readFile(boundBlockmap(cache, version), 'utf8'))
    if (typeof sha512 !== 'string' || typeof blockmap !== 'string' || !blockmap) return
    const hash = createHash('sha512')
    for await (const chunk of createReadStream(installer)) {
      if (options.cancellationToken.cancelled) return
      hash.update(chunk)
    }
    if (hash.digest('base64') === sha512) return Buffer.from(blockmap, 'base64')
  } catch {
    // A missing or unreadable cache can be reconstructed from the release feed.
  }
}

export class WindowsPreviewUpdater extends NsisUpdater {
  protected override async differentialDownloadInstaller(
    fileInfo: ResolvedUpdateFileInfo,
    options: DownloadUpdateOptions,
    installerPath: string,
    provider: Provider<UpdateInfo>,
    oldInstallerFileName: string
  ): Promise<boolean> {
    const helper = this.downloadedUpdateHelper
    if (!helper) return true
    const current = join(helper.cacheDir, sdkBlockmap)
    const pending = join(helper.cacheDirForPendingUpdate, sdkBlockmap)
    try {
      // The SDK promotes its current.blockmap when downloading, before Windows
      // replaces installer.exe. A cancelled update therefore leaves a stale map.
      await rm(current, { force: true })
      await rm(pending, { force: true })
      const blockmap = await recoverBlockmap(
        helper.cacheDir, this.currentVersion.version, join(helper.cacheDir, oldInstallerFileName), options
      )
      if (blockmap) await writeFile(current, blockmap)
    } catch (error) {
      this._logger.warn(`Cannot prepare the Windows differential cache: ${String(error)}`)
      return true
    }

    const fullDownload = await super.differentialDownloadInstaller(fileInfo, options, installerPath, provider, oldInstallerFileName)
    const sha512 = fileInfo.info.sha512
    if (sha512) {
      const receipt = boundBlockmap(helper.cacheDir, options.updateInfoAndProvider.info.version)
      const draft = `${receipt}.${randomUUID()}.tmp`
      try {
        const blockmap = await readFile(pending, 'base64')
        await writeFile(draft, JSON.stringify({ sha512, blockmap }), { mode: 0o600, flag: 'wx' })
        await rename(draft, receipt)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          this._logger.warn(`Cannot preserve the Windows differential cache: ${String(error)}`)
        }
      } finally {
        await rm(draft, { force: true }).catch(() => {})
      }
    }
    return fullDownload
  }
}
