import { maxChoiceBytes, type CommandReader } from './siren-reader'
import { choiceRevision, devicePreview, revisionPrefix, revisionWords } from '../quick-command/choice-revision'

function words(text: string) {
  return text.replace(/[ ，,]/gu, '').replace(/[。.]$/u, '').replace(/mcp/giu,'MCP')
}

// The recognizers can change the case of an unfinished MCP or the
// honorific before an option. Only compare these as previews. The two
// completed requests must still agree on every word, including 你/您.
function prefixWords(text: string) {
  return words(text).replace(/^(麻烦|请)您/u,'$1你').replace(/mc?$/iu, word=>word.toUpperCase())
}

// This object belongs to one utterance, even if a second socket has
// already started. Partials from either recognizer may veto an early
// result but never replace either of the two full, local readings.
export class ChoiceAudio {
  private frames: Uint8Array[] = []
  private remote = ''
  private local = ''
  private blocked = false
  private retry?: 'pending' | 'restored'
  private prefixReady?: () => void

  push(pcm: Uint8Array, total: number) {
    if (total > maxChoiceBytes) this.block()
    if (!this.blocked) this.frames.push(pcm)
  }

  observe(source: 'remote' | 'local', text: string) {
    if (this.blocked) return
    const preview = text.length <= 96 ? prefixWords(source === 'local' ? devicePreview(text) : text) : ''
    const part = source === 'local' ? revisionPrefix(preview) : preview
    if (!part) return this.block()
    if (!part.startsWith(this[source])) {
      // The device sometimes reissues a public noun without its final
      // character. Never shorten the stored prefix. Require a subsequent
      // preview to restore it verbatim, even if both finals agree.
      if (source === 'local' && !this.retry && this.local.slice(0,-1) === part &&
          /(?:侧边?栏|边栏|知识库|任务|中心|首页|面板|看板|文稿|标签页?|选项卡?|按钮|分类|页签|类型|状态|MCP)$/u.test(this.local)) {
        this.retry = 'pending'
        return
      }
      return this.block()
    }
    if (source === 'local' && this.retry === 'pending') this.retry = 'restored'
    this[source] = part
    if (source === 'remote' && part.length >= 2) this.prefixReady?.()
  }

  private block() {
    this.blocked = true
    this.frames = []
    this.prefixReady?.()
  }

  // Negated options stay local. A hosted prefix, if one already exists,
  // has veto power only. A rollback, a missing tail or a different first
  // choice invalidates the entire turn, even if the last label matches.
  async revise(reader: CommandReader, final: string, signal: AbortSignal) {
    const choice = choiceRevision(final)
    if (!choice || this.retry || !reader.ready || signal.aborted || !this.frames.length || !this.local ||
        !revisionPrefix(choice.words).startsWith(revisionWords(this.local)) ||
        !choice.words.startsWith(revisionWords(this.remote))) return
    const pending = reader.decode(Buffer.concat(this.frames), signal)
    this.frames = []
    const other = await pending
    if (other && !this.blocked && !signal.aborted && choiceRevision(other)?.words === choice.words)
      return choice.request
  }

  // For short commands the first hosted partial can arrive after both
  // local results. Keep only the agreement, never delay the hosted final.
  // Its cancellation, timeout or a new contradiction also releases us.
  private waitForPrefix(signal: AbortSignal) {
    return new Promise<void>((resolve) => {
      const finish = () => {
        signal.removeEventListener('abort', finish)
        this.prefixReady = undefined
        resolve()
      }
      this.prefixReady = finish
      signal.addEventListener('abort', finish, { once: true })
    })
  }

  async confirm(reader: CommandReader, final: string, accepted: string, signal: AbortSignal) {
    const expected = words(final)
    const preview = prefixWords(final)
    if (
      !reader.ready ||
      this.retry === 'pending' ||
      signal.aborted ||
      !this.frames.length ||
      !this.local ||
      expected !== words(accepted) ||
      !preview.startsWith(this.local)
    )
      return false
    const pending = reader.decode(Buffer.concat(this.frames), signal)
    this.frames = []
    const other = await pending
    if (!other || this.blocked || signal.aborted || words(other) !== expected) return false
    if (this.remote.length < 2) await this.waitForPrefix(signal)
    return !this.blocked && !signal.aborted && this.remote.length >= 2 && preview.startsWith(this.remote)
  }

  async matchSearch(reader: CommandReader, final: string, device: string, hosted: string, signal: AbortSignal) {
    const a = words(device), b = words(hosted)
    if (!reader.ready || this.blocked || this.retry || signal.aborted || !this.frames.length || a === b ||
        !this.local || !a.startsWith(this.local) || words(final) !== a ||
        this.remote.length < 2 || !b.startsWith(this.remote)) return
    const pending = reader.decode(Buffer.concat(this.frames), signal)
    this.frames = []
    const result = await pending
    if (!result || signal.aborted || this.blocked) return
    const other = words(result)
    return other === a ? 'device' as const : other === b ? 'hosted' as const : undefined
  }
}
