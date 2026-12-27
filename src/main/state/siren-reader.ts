import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import spec from './siren-model.json'
import zipformer from './siren-zipformer.json'
import { fork, type ChildProcess } from 'node:child_process'

export type CommandReader = {
  readonly ready: boolean
  readonly loadingModel?: boolean
  readonly model?: 'sensevoice' | 'x-asr'
  prepare(): void
  decode(pcm: Uint8Array, signal: AbortSignal): Promise<string | undefined>
  dispose(): void
}

export const maxChoiceBytes = 8 * 16000 * 2
const answerMs = 260
const retireMs = 640
const cache = join(homedir(), 'Library', 'Caches', 'com.evanarts.sherlock', 'siren')
const defaultDirectory = join(cache, spec.folder)

function installed(root: string | undefined, files: object): root is string {
  return !!root && Object.keys(files).every(name => existsSync(join(root, name)))
}

// One private process per active Siren microphone. No recorder, polling,
// network, disk writes or request queue. The hosted stream stays in flight
// when the local decoder is not ready or has missed its deadline.
export class SirenReader implements CommandReader {
  private child?: ChildProcess
  private disposed = false
  private consecutiveFailures = 0
  private retryAt = 0
  private loaded?: 'sensevoice' | 'x-asr'
  private serial = 0
  private loading?: NodeJS.Timeout
  private job?: { id: number; finish: (text?: string) => void; expired?: boolean; prepareRequested?: boolean }
  constructor(
    private modulePath: string,
    private runtime: string,
    private directory = defaultDirectory,
    private alternate = directory === defaultDirectory ? join(cache, zipformer.folder) : undefined,
  ) {}
  get model() {
    return this.loaded
  }
  get loadingModel() {
    return !!this.child?.connected && !this.loaded
  }
  get ready() {
    return !!this.child?.connected && !!this.loaded && !this.job
  }
  prepare() {
    if (this.disposed || performance.now() < this.retryAt) return
    if (this.child) {
      // Preserve a request for a new turn if this late worker later
      // proves stuck. A normal response releases the slot directly.
      if (this.job?.expired) this.job.prepareRequested = true
      return
    }
    const extra = installed(this.alternate, zipformer.files) ? [this.alternate] : []
    if (!existsSync(this.runtime) || !existsSync(this.modulePath) ||
        (!extra.length && !installed(this.directory, spec.files))) {
      this.retryAt = performance.now() + 30_000
      return
    }
    try {
      const child = (this.child = fork(this.modulePath, [this.directory, ...extra], {
        execPath: this.runtime,
        execArgv: [],
        serialization: 'json',
        env: { LANG: 'en_US.UTF-8' },
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      }))
      const failed = () => this.failed(child)
      this.loading = setTimeout(failed, 5000)
      child.on('error', failed)
      child.once('exit', failed)
      child.once('disconnect', failed)
      child.on('message', (response: unknown) => {
        if (child !== this.child) return
        if (response === 'ready' || response === 'ready-x-asr') {
          clearTimeout(this.loading)
          this.loaded = response === 'ready' ? 'sensevoice' : 'x-asr'
        } else if (
          this.job &&
          response &&
          typeof response === 'object' &&
          'id' in response &&
          response.id === this.job.id
        ) {
          const job = this.job
          this.job = undefined
          this.consecutiveFailures = 0
          job.finish('words' in response && typeof response.words === 'string' ? response.words : undefined)
        }
      })
    } catch {
      this.failed(this.child)
    }
  }
  decode(pcm: Uint8Array, signal: AbortSignal): Promise<string | undefined> {
    const child = this.child
    if (
      !child ||
      !this.ready ||
      signal.aborted ||
      pcm.byteLength < 6400 ||
      pcm.byteLength > maxChoiceBytes ||
      pcm.byteLength % 2
    )
      return Promise.resolve(undefined)
    const id = ++this.serial
    return new Promise((resolve) => {
      // An overloaded decoder might be a few frames late. Decline this
      // answer on time, but let the worker finish its single active job.
      // A second caller cannot queue audio or use the discarded result.
      const deadline = performance.now() + answerMs
      const cancel = () => resolve(undefined)
      let timer = setTimeout(() => {
        if (this.job?.id !== id) return
        this.job.expired = true
        cancel()
        signal.removeEventListener('abort', cancel)
        timer = setTimeout(() => {
          if (this.job?.id === id) this.failed(child)
        }, Math.max(0, deadline + retireMs - answerMs - performance.now()))
      }, answerMs)
      function finish(words?: string) {
        clearTimeout(timer)
        signal.removeEventListener('abort', cancel)
        // IPC and timer callbacks can arrive out of order after a stall.
        resolve(signal.aborted || performance.now() >= deadline ? undefined : words)
      }
      signal.addEventListener('abort', cancel, { once: true })
      this.job = { id, finish }
      // The Electron and bundled Node V8 serialization versions can differ.
      // Copy only the actual slice. Never serialize a pooled backing store.
      const samples = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString('base64')
      try {
        child.send({ id, samples }, (error) => {
          if (error) this.failed(child)
        })
      } catch {
        this.failed(child)
      }
    })
  }
  dispose() {
    this.disposed = true
    this.retire()
  }
  // Retry only on explicit demand, respecting the existing backoff and
  // never resending PCM. Old processes can still report a delayed exit.
  private failed(child: ChildProcess | undefined) {
    if (this.disposed || this.child !== child) return
    const prepare = this.job?.prepareRequested
    const delay = [0, 1000, 5000][this.consecutiveFailures++] ?? 30_000
    this.retryAt = performance.now() + delay
    this.retire()
    if (prepare) this.prepare()
  }
  private retire() {
    const child = this.child
    this.child = undefined
    this.loaded = undefined
    clearTimeout(this.loading)
    this.job?.finish()
    this.job = undefined
    if (child && child.exitCode === null && !child.killed) child.kill()
  }
}
