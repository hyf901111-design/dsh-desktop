import { maxChoiceBytes, type CommandReader } from './siren-reader'

function words(text: string) {
  return text.replace(/[ ，,]/gu, '').replace(/[。.]$/u, '')
}

// This object belongs to one utterance, even if a second socket has
// already started. Partials from either recognizer may veto an early
// result but never replace either of the two full, local readings.
export class ChoiceAudio {
  private frames: Uint8Array[] = []
  private remote = ''
  private local = ''
  private blocked = false

  push(pcm: Uint8Array, total: number) {
    if (total > maxChoiceBytes) this.block()
    if (!this.blocked) this.frames.push(pcm)
  }

  observe(source: 'remote' | 'local', text: string) {
    if (this.blocked) return
    const part = text.length <= 96 ? words(text) : ''
    if (!part || !part.startsWith(this[source])) return this.block()
    this[source] = part
  }

  private block() {
    this.blocked = true
    this.frames = []
  }

  async confirm(reader: CommandReader, final: string, accepted: string, signal: AbortSignal) {
    const expected = words(final)
    if (
      !reader.ready ||
      signal.aborted ||
      !this.frames.length ||
      !this.local ||
      expected !== words(accepted) ||
      !expected.startsWith(this.local)
    )
      return false
    const audio = Buffer.concat(this.frames)
    this.frames = []
    const other = await reader.decode(audio, signal)
    return (
      !!other &&
      !this.blocked &&
      !signal.aborted &&
      words(other) === expected &&
      this.remote.length >= 2 &&
      expected.startsWith(this.remote)
    )
  }
}
