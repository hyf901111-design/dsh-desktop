export const maximumFactoryAssetBytes = 64 * 1024 * 1024
export interface FactoryAssetStorage {
  read(id: string): Promise<Blob | undefined>
  write(id: string, file: Blob): Promise<void>
}
