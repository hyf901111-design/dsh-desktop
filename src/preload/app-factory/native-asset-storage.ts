import { maximumFactoryAssetBytes, type FactoryAssetStorage } from '../../shared/app-factory-assets'

export function createNativeFactoryAssetStorage(ipc: { invoke(channel: string, ...args: unknown[]): Promise<any> },
  getOwner: () => string | null | undefined): FactoryAssetStorage {
  return {
    async write(id, file) {
      const owner = getOwner()
      if (!owner) throw Error('当前账户尚未就绪。')
      if (file.size > maximumFactoryAssetBytes) throw Error('单份画板附件最多支持 64 MB。')
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (owner !== getOwner()) throw Error('附件所属账户已变化。')
      await ipc.invoke('app-factory:asset-write', owner, id, file.type.split(';')[0]?.trim().toLowerCase() || '', bytes)
    },
    async read(id) {
      const owner = getOwner()
      if (!owner) throw Error('当前账户尚未就绪。')
      const result = await ipc.invoke('app-factory:asset-read', owner, id)
      if (owner !== getOwner()) throw Error('附件所属账户已变化。')
      if (!result) return
      return new Blob([result.bytes], { type: result.mime })
    }
  }
}
