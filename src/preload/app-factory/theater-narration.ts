import { createNarrator } from '../../../packages/presentation-editor/overlay/narration.js'
import { theaterSampleRate } from '../../../packages/digital-efund/src/live-audio'
import type { ReadingAction, ReadingState, ReadingUpdate } from '../../../packages/digital-efund/src/projection-link'
import type { TwinSpeech } from '../../shared/twin-voice'
import { loadTwinSpeech, speechMessage } from '../twin-speech'

type Speaker = Pick<TwinSpeech, 'owner' | 'voice'>
type Reading = Pick<ReadingAction, 'book' | 'index' | 'run'> & { speaker: Speaker; text: string; state: ReadingState }
type Host = {
  active(): boolean
  speaker(): Speaker | undefined
  changed(update: ReadingUpdate): void
  send(samples: Float32Array): void
  speaking(on: boolean): void
}

// One presenter synthesizes once. The native voice and the MP3 never cross
// into the WebGL frame. Listeners get the same audio stream as for a movie.
export function theaterNarration(doc: Document, host: Host) {
  const win = doc.defaultView!
  let reading: Reading | undefined
  let audio: AudioContext | undefined
  let detach: (() => void) | undefined
  function disconnect() {
    detach?.()
    detach = undefined
  }
  function makeAudio() {
    disconnect()
    const player = new win.Audio()
    const ctx = audio ??= new win.AudioContext({ sampleRate: theaterSampleRate })
    void ctx.resume().catch(() => {})
    const source = ctx.createMediaElementSource(player)
    source.connect(ctx.destination)
    const buffer = ctx.createScriptProcessor(1024, 1, 1)
    buffer.onaudioprocess = ({ inputBuffer }) => {
      if (reading?.state === 'playing' && host.active() && !doc.hidden && !player.paused && !player.ended)
        host.send(inputBuffer.getChannelData(0))
    }
    source.connect(buffer)
    buffer.connect(ctx.destination)
    detach = () => {
      buffer.onaudioprocess = null
      source.disconnect()
      buffer.disconnect()
    }
    return player
  }
  function update(state: ReadingState, error?: string) {
    if (!reading) return
    const { book, index, run } = reading
    reading.state = state
    if (state === 'idle' || state === 'finished') {
      reading = undefined
      disconnect()
    }
    host.speaking(state === 'playing' || state === 'loading')
    host.changed({ book, index, run, state, error })
  }
  // The slide player looks ahead while speaking. The main process has a
  // single twin-speech channel: parallel requests would cancel each other.
  let pending = Promise.resolve()
  const narrator = createNarrator({
    makeAudio,
    load(text, _demo, signal) {
      const entry = reading
      const result = pending.then(() => {
        signal.throwIfAborted()
        if (!entry || entry !== reading || !host.active() || host.speaker()?.owner !== entry.speaker.owner)
          throw Error(speechMessage('login'))
        return loadTwinSpeech({ ...entry.speaker, text, preview: false }, signal)
      })
      pending = result.then(() => {}, () => {})
      return result
    },
    changed(state, error) {
      // The presentation player issues an idle transition before reporting
      // an error. Leave the matching run attached until the error arrives.
      if (state !== 'idle' || error) update(state, error)
    },
    finished() { update('finished') },
  })
  function stop() {
    narrator.stop()
    update('idle')
  }
  function pause() {
    if (reading && reading.state !== 'paused') narrator.toggle(reading.text)
  }
  function visibility() {
    if (doc.hidden) pause()
  }
  doc.addEventListener('visibilitychange', visibility)
  return {
    stop, pause,
    release(book: string) { if (reading?.book === book) stop() },
    request(command: ReadingAction, cue?: string) {
      const { action, book, index, run } = command
      if (!host.active() || !Number.isSafeInteger(run)) throw Error('请在讲台上操作。')
      if (action !== 'start') {
        if (!reading || book !== reading.book || index !== reading.index || run !== reading.run) return
        if (action === 'stop') stop()
        else if (action === 'pause') pause()
        else if (action === 'resume' && reading.state === 'paused' && !doc.hidden) narrator.toggle(reading.text)
        return
      }
      const text = command.draft ?? cue
      if (typeof text !== 'string' || !text.trim() || text.length > 24000) throw Error('请先填写本页讲稿。')
      const speaker = host.speaker()
      if (!speaker) throw Error(speechMessage('login'))
      if (doc.hidden) throw Error('请回到剧院后再朗读。')
      stop()
      reading = { book, index, run, speaker, text, state: 'loading' }
      narrator.toggle(text)
    },
    dispose() {
      stop()
      doc.removeEventListener('visibilitychange', visibility)
      void audio?.close().catch(() => {})
      audio = undefined
    },
  }
}
