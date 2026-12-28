import { createHash } from 'node:crypto'
import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as ort from 'onnxruntime-node'

type Files = Record<string, { size: number; sha256: string }>

// Accept data from the local cache only for exact built-in manifests.
// Never pass an external path or dynamically selected model to the runtime.
export function pinnedFiles<T extends Files>(directory: string, files: T) {
  return (name: keyof T & string) => {
    const { size, sha256 } = files[name]!
    const file = join(directory, name)
    const info = lstatSync(file)
    if (!info.isFile() || info.size !== size) throw Error('Missing ASR resource')
    const bytes = readFileSync(file)
    if (bytes.length !== size || createHash('sha256').update(bytes).digest('hex') !== sha256)
      throw Error('Unverified ASR resource')
    return bytes
  }
}

export function modelSession(bytes: Buffer, threads = 4) {
  return ort.InferenceSession.create(bytes, {
    intraOpNumThreads: threads,
    interOpNumThreads: 1,
    extra: { session: { 'intra_op.allow_spinning': '0', 'inter_op.allow_spinning': '0' } },
  })
}
