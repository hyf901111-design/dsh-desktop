import { fork, type ChildProcess } from 'node:child_process'
import type { LocalMemoryConfig } from '../memory/semantic'

export type EmbeddingMode = 'query' | 'passage'
export type EmbedText = (texts: string[], mode: EmbeddingMode) => Promise<number[][] | undefined>

export function unitVector(input: unknown, dimensions: number): Float32Array | undefined {
  if (!Array.isArray(input) || input.length !== dimensions || !input.every(value => Number.isFinite(value))) return
  const norm = Math.hypot(...input)
  if (norm > 0 && Number.isFinite(norm)) return Float32Array.from(input, value => value / norm)
}

/** A separate worker keeps knowledge indexing independent of memory recall. */
export class KnowledgeEmbedding {
  private child?: ChildProcess
  private pending = new Map<number, (vectors?: number[][]) => void>()
  private sequence = 0
  private idle?: ReturnType<typeof setTimeout>

  constructor(private readonly config: LocalMemoryConfig) {}

  embed: EmbedText = async (texts, mode) => {
    clearTimeout(this.idle)
    const child = this.child ?? this.start()
    const id = ++this.sequence
    return new Promise(resolve => {
      const timer = setTimeout(() => this.close(), 20_000)
      timer.unref()
      this.pending.set(id, vectors => {
        clearTimeout(timer)
        this.pending.delete(id)
        if (!this.pending.size && this.child) {
          this.idle = setTimeout(() => this.close(), 90_000)
          this.idle.unref()
        }
        resolve(vectors)
      })
      child.send({ id, command: { type: 'embed', texts, mode } }, error => {
        if (error && this.child === child) this.close()
      })
    })
  }

  private start() {
    const child = fork(this.config.worker, [], {
      execPath: this.config.node, stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      env: { ...process.env, EWORK_MEMORY_MODEL_DIRECTORY: this.config.model }, serialization: 'json'
    })
    this.child = child
    child.on('message', (response: { id: number; value?: { vectors?: number[][] } }) => {
      if (this.child === child) this.pending.get(response.id)?.(response.value?.vectors)
    })
    const gone = () => { if (this.child === child) this.close() }
    child.on('error', gone)
    child.on('exit', gone)
    return child
  }

  close() {
    clearTimeout(this.idle)
    const child = this.child
    this.child = undefined
    child?.kill()
    for (const finish of this.pending.values()) finish()
  }
}
