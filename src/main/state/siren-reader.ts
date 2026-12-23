import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import spec from './siren-model.json'
import { fork, type ChildProcess } from 'node:child_process'

export type CommandReader = {
  readonly ready: boolean
  readonly loadingModel?: boolean
  prepare(): void
  decode(pcm: Uint8Array, signal: AbortSignal): Promise<string | undefined>
  dispose(): void
}

export const maxChoiceBytes = 8 * 16000 * 2

// One private process per active Siren microphone. No recorder, polling,
// network, disk writes or request queue. The hosted stream stays in flight
// when the local decoder is not ready or has missed its deadline.
export class SirenReader implements CommandReader {
  private child?: ChildProcess
  private started = false
  private loaded = false
  private serial = 0
  private loading?: NodeJS.Timeout
  private job?: { id: number; finish: (text?: string) => void }
  constructor(
    private modulePath: string,
    private runtime: string,
    private directory = join(homedir(), 'Library', 'Caches', 'com.evanarts.sherlock', 'siren', spec.folder),
  ) {}
  get loadingModel() {
    return !!this.child?.connected && !this.loaded
  }
  get ready() {
    return !!this.child?.connected && this.loaded && !this.job
  }
  prepare() {
    if (this.started) return
    this.started = true
    if (
      ![this.runtime, this.modulePath, ...Object.keys(spec.files).map((name) => join(this.directory, name))].every(
        existsSync,
      )
    )
      return
    try {
      const child = (this.child = fork(this.modulePath, [this.directory], {
        execPath: this.runtime,
        execArgv: [],
        serialization: 'json',
        env: { LANG: 'en_US.UTF-8' },
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      }))
      this.loading = setTimeout(() => this.dispose(), 5000)
      child.on('error', () => this.dispose())
      child.once('exit', () => this.dispose())
      child.on('message', (response: unknown) => {
        if (child !== this.child) return
        if (response === 'ready') {
          clearTimeout(this.loading)
          this.loaded = true
        } else if (
          this.job &&
          response &&
          typeof response === 'object' &&
          'id' in response &&
          response.id === this.job.id
        ) {
          const job = this.job
          this.job = undefined
          job.finish('words' in response && typeof response.words === 'string' ? response.words : undefined)
        }
      })
    } catch {
      this.dispose()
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
      // Ignore a cancelled reply, but keep the slot and its deadline until
      // inference ends. No unbounded backlog if the child has stalled.
      const cancel = () => resolve(undefined)
      const timer = setTimeout(() => this.dispose(), 260)
      function finish(words?: string) {
        clearTimeout(timer)
        signal.removeEventListener('abort', cancel)
        resolve(signal.aborted ? undefined : words)
      }
      signal.addEventListener('abort', cancel, { once: true })
      this.job = { id, finish }
      // The Electron and bundled Node V8 serialization versions can differ.
      // Copy only the actual slice. Never serialize a pooled backing store.
      const samples = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString('base64')
      try {
        child.send({ id, samples }, (error) => {
          if (error) this.dispose()
        })
      } catch {
        this.dispose()
      }
    })
  }
  dispose() {
    const child = this.child
    this.child = undefined
    this.loaded = false
    clearTimeout(this.loading)
    this.job?.finish()
    this.job = undefined
    if (child && child.exitCode === null && !child.killed) child.kill()
  }
}
