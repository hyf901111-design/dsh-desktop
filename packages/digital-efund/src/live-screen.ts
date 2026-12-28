import * as T from 'three'
import type { Projector } from './projector'
import type { Cinema } from './theater'
import { theaterAudio, theaterSampleRate as sampleRate } from './live-audio'

// Only pixels from the active decoder cross the room boundary. In particular,
// the speaker's monitors, cue text, source handles and workspace never do.
const slide = 1,
  movie = 2,
  sound = 3,
  header = 5

function packet(kind: number, epoch: number, length: number) {
  const bytes = new Uint8Array(header + length)
  bytes[0] = kind
  new DataView(bytes.buffer).setUint32(1, epoch)
  return bytes
}

const jpeg = (page: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => page.toBlob(resolve, 'image/jpeg', quality))

type Emit = (value: object) => void

export function liveScreen(
  cinema: Cinema,
  player: Projector,
  send: Emit,
  redraw: () => void,
  audioChanged: () => void,
  failed: () => void,
) {
  let publishing = 0,
    generation = 0
  let timer = 0,
    encoding = false,
    again = false
  let lastSource: Projector['source'], lastTime: number | undefined
  let lastVideo: HTMLVideoElement | undefined
  let wasPlaying = false
  const frame = document.createElement('canvas')
  const context = frame.getContext('2d', { alpha: false })!

  // Use just the file's audio track. Never request a microphone, an input
  // device or the system mix. Disconnect the capture as the last viewer leaves.
  let captured: HTMLVideoElement | undefined
  let detach: (() => void) | undefined
  let audio: AudioContext | undefined
  const getAudio = () => (audio ??= new AudioContext({ sampleRate }))
  function capture(video?: HTMLVideoElement) {
    if (captured === video) return
    detach?.()
    captured = video
    detach = undefined
    if (!video) return
    try {
      const stream = (video as HTMLVideoElement & { captureStream(): MediaStream }).captureStream()
      stream.getVideoTracks().forEach((track) => track.stop())
      const close = () => stream.getTracks().forEach((track) => track.stop())
      detach = close
      if (!stream.getAudioTracks().length) return
      const ctx = getAudio()
      void ctx.resume().catch(() => {})
      const source = ctx.createMediaStreamSource(stream)
      // The scene runs inside an offline sandbox. No separate worklet URL or
      // external codec is required. The local decoder still owns local output.
      const tap = ctx.createScriptProcessor(1024, 1, 1)
      tap.onaudioprocess = ({ inputBuffer }) => {
        if (
          !publishing ||
          video !== player.video ||
          video.paused ||
          video.ended ||
          video.seeking ||
          video.muted ||
          !video.volume
        )
          return
        send(theaterAudio(publishing, inputBuffer.getChannelData(0)))
      }
      source.connect(tap)
      tap.connect(ctx.destination)
      detach = () => {
        tap.onaudioprocess = null
        source.disconnect()
        tap.disconnect()
        close()
      }
    } catch {
      /* The screen remains usable for silent and unsupported media. */
    }
  }

  async function encode(source: NonNullable<Projector['source']>, moving: boolean) {
    const token = generation,
      epoch = publishing
    const width = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth
    const height = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight
    if (!width || !height) return
    encoding = true
    try {
      // Reuse the already isolated raster. Cap a busy board well below the
      // relay's one-second budget and avoid an extra lossy canvas pass.
      const board = player.boardPage
      const maxBytes = board ? 225000 : moving ? 320000 : 2097152
      if (board && board.size + header <= maxBytes && width <= 2048 && height <= 2048) {
        const bytes = packet(slide, epoch, board.size)
        bytes.set(new Uint8Array(await board.arrayBuffer()), header)
        if (token === generation && epoch === publishing && player.source === source) send(bytes.buffer)
        return
      }
      const scale = Math.min(1, (moving || board ? 1152 : 2048) / Math.max(width, height))
      const w = Math.max(1, Math.round(width * scale)),
        h = Math.max(1, Math.round(height * scale))
      if (frame.width !== w || frame.height !== h) {
        frame.width = w
        frame.height = h
      }
      context.drawImage(source, 0, 0, w, h)
      let blob = await jpeg(frame, moving ? 0.76 : 0.93)
      if (blob && blob.size + header > maxBytes) blob = await jpeg(frame, moving || board ? 0.45 : 0.72)
      if (token !== generation || !blob || !epoch) return
      if (blob.size + header > maxBytes) {
        if (!moving) failed()
        return
      }
      const bytes = packet(moving ? movie : slide, epoch, blob.size)
      bytes.set(new Uint8Array(await blob.arrayBuffer()), header)
      if (token === generation && epoch === publishing && player.source === source) send(bytes.buffer)
    } catch {
      if (token === generation && !moving) failed()
    } finally {
      encoding = false
      if (again) {
        again = false
        sync(true)
      }
    }
  }
  function sync(force = false) {
    clearTimeout(timer)
    if (!publishing) return
    const { source, video, loaded } = player
    const playing = !!video && !video.paused && !video.ended
    capture(loaded ? video : undefined)
    const change = source !== lastSource || playing !== wasPlaying || lastVideo !== video
    if (change) {
      generation++
      if ((!source && lastSource) || (lastVideo && video !== lastVideo)) send({ op: 'clear', epoch: publishing })
    }
    const time = video?.currentTime
    if (source && !video?.seeking && (force || change || time !== lastTime)) {
      if (encoding) again = true
      else void encode(source, playing)
      lastTime = time
    }
    wasPlaying = playing
    lastVideo = video
    lastSource = source
    if (playing && source) timer = window.setTimeout(sync, 63)
  }
  function publish(epoch: number) {
    if (publishing === epoch) return
    publishing = epoch
    generation++
    clearTimeout(timer)
    again = wasPlaying = false
    lastTime = lastVideo = lastSource = undefined
    if (epoch) sync(true)
    else {
      capture()
      frame.width = frame.height = 1
    }
  }

  const canvas = document.createElement('canvas')
  const draw = canvas.getContext('2d', { alpha: false })!
  let texture: T.CanvasTexture | undefined
  let sequence = 0,
    active = 0
  let pending: ArrayBuffer | undefined
  const queue = new Set<AudioBufferSourceNode>()
  let next = 0,
    muted = false,
    audible = false
  function silence() {
    next = 0
    for (const clip of queue) {
      clip.stop()
      clip.disconnect()
    }
    queue.clear()
  }
  function audioPacket(data: ArrayBuffer) {
    if (data.byteLength > 8197 || data.byteLength % 2 !== 1 || data.byteLength <= header) return
    if (!audible) {
      audible = true
      audioChanged()
    }
    if (muted || document.hidden) return
    const ctx = getAudio()
    if (ctx.state !== 'running') {
      audioChanged()
      return
    }
    const now = ctx.currentTime
    if (next - now > 0.24) return
    const samples = ctx.createBuffer(1, (data.byteLength - header) / 2, sampleRate)
    const view = new DataView(data)
    const output = samples.getChannelData(0)
    for (let i = 0; i < output.length; i++) output[i] = view.getInt16(header + 2 * i, true) / 32768
    const clip = ctx.createBufferSource()
    clip.buffer = samples
    clip.connect(ctx.destination)
    clip.onended = () => {
      queue.delete(clip)
      clip.disconnect()
    }
    queue.add(clip)
    if (next < now) next = now + 0.045
    clip.start(next)
    next += samples.duration
  }
  function reset() {
    sequence++
    pending = undefined
    if (texture) {
      cinema.project()
      texture.dispose()
      texture = undefined
      canvas.width = canvas.height = 1
      redraw()
    }
    audible = false
    silence()
    audioChanged()
  }
  // Decode at most one image at once. A slow viewer drops intermediate frames
  // rather than replaying them after a page turn, seek or change of speaker.
  async function receive(data: ArrayBuffer) {
    if (data.byteLength < 7 || data.byteLength > 2097152 || publishing) return
    const kind = new Uint8Array(data)[0]
    const epoch = new DataView(data).getUint32(1)
    if (kind === sound) {
      audioPacket(data)
      return
    }
    if (kind !== slide && kind !== movie) return
    if (kind === movie) send({ op: 'ack', epoch })
    if (active) {
      pending = data
      return
    }
    const token = sequence
    let bitmap: ImageBitmap | undefined
    active++
    try {
      bitmap = await createImageBitmap(new Blob([data.slice(header)], { type: 'image/jpeg' }))
      if (sequence !== token || bitmap.width > 2048 || bitmap.height > 2048) return
      if (!texture || canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        texture?.dispose()
        texture = new T.CanvasTexture(canvas)
        texture.colorSpace = T.SRGBColorSpace
        texture.generateMipmaps = kind === slide
        texture.minFilter = kind === slide ? T.LinearMipmapLinearFilter : T.LinearFilter
        cinema.project(texture, canvas.width / canvas.height)
      }
      draw.drawImage(bitmap, 0, 0)
      texture.needsUpdate = true
      redraw()
    } catch {
      /* The next independent frame can always be decoded. */
    } finally {
      bitmap?.close()
      active--
      if (pending) {
        const newer = pending
        pending = undefined
        void receive(newer)
      }
    }
  }
  return {
    sync,
    publish,
    reset,
    receive,
    silence,
    get audible() {
      return audible
    },
    get silent() {
      return muted || audio?.state === 'suspended'
    },
    async toggle() {
      const ctx = getAudio()
      if (muted || ctx.state === 'suspended') {
        muted = false
        await ctx.resume().catch(() => {})
      } else {
        muted = true
        silence()
      }
      audioChanged()
    },
    dispose() {
      publish(0)
      reset()
      const previous = audio
      audio = undefined
      if (previous) void previous.close().catch(() => {})
    },
  }
}
