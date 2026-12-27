import * as T from 'three'
import type { Cinema } from './theater'

// The local queue is separate from the active client projection. Keep at
// most one media decoder and one live screen texture.
const still = /\.(png|jpg|jpeg|webp|avif)$/i
const film = /\.(mp4|m4v|mov|ogv|webm)$/i
const audio = /\.(mp3|m4a|aac|ogg|wav|flac|opus|aiff|caf)$/i
export const mediaTypes = '.mp4,.m4v,.mov,.webm,.ogv,.png,.jpg,.jpeg,.avif,.webp'
export const timeCode = (seconds: number) => {
  const value = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  const hours = Math.floor(value / 3600)
  const pad = (v: number) => String(v).padStart(2, '0')
  return (hours ? hours + ':' : '') + pad(Math.floor(value / 60) % 60) + ':' + pad(value % 60)
}

export class Projector {
  readonly files: File[] = []
  selected = -1
  volume = 0.72
  muted = false
  error = ''
  loaded = false
  video?: HTMLVideoElement
  // Both monitors sample the decoder already used by the silver screen.
  source?: HTMLVideoElement | HTMLImageElement
  // A running research board is already a sequence of screen-only JPEGs.
  boardPage?: Blob
  private boardMap?: T.Texture
  material?: File
  private release?: () => void
  constructor(
    private screen: Cinema,
    private update: () => void,
  ) {}
  get current() {
    return this.files[this.selected]
  }
  add(list: FileList | File[]) {
    let start = -1
    for (const file of list) {
      if (!still.test(file.name) && !film.test(file.name)) continue
      const found = this.files.findIndex(
        (f) => f.name === file.name && f.size === file.size && f.lastModified === file.lastModified,
      )
      const i = found >= 0 ? found : this.files.push(file) - 1
      if (start < 0) start = i
    }
    if (start >= 0) this.select(start)
    else {
      this.error = '请选择 MP4、MOV、WebM 视频或常用图片。'
      this.update()
    }
  }
  private stop() {
    this.release?.()
    this.release = undefined
    this.boardMap = this.boardPage = undefined
    this.video = this.source = this.material = undefined
    this.loaded = false
    this.selected = -1
    this.error = ''
  }
  clear() {
    this.stop()
    this.files.length = 0
    this.update()
  }
  remove(index: number) {
    if (!this.files[index]) return
    this.files.splice(index, 1)
    if (this.selected === index) this.stop()
    else if (index < this.selected) this.selected--
    this.update()
  }
  end() {
    this.stop()
    this.update()
  }
  page(image: HTMLImageElement, boardPage?: Blob) {
    if (boardPage && this.boardMap && this.source instanceof HTMLImageElement &&
      image.naturalWidth === this.source.naturalWidth && image.naturalHeight === this.source.naturalHeight) {
      this.source = image
      this.boardPage = boardPage
      this.boardMap.image = image
      this.boardMap.needsUpdate = true
      this.update()
      return
    }
    this.stop()
    this.source = image
    const map = new T.Texture(image)
    if (boardPage) {
      this.boardPage = boardPage
      this.boardMap = map
    }
    map.colorSpace = T.SRGBColorSpace
    map.needsUpdate = true
    this.screen.project(map, image.naturalWidth / image.naturalHeight)
    this.loaded = true
    this.release = () => {
      this.screen.project()
      map.dispose()
    }
    this.update()
  }
  select(index: number) {
    const file = this.files[index]
    if (file) this.open(file, index)
  }
  open(file: File, index = -1) {
    this.stop()
    this.selected = index
    this.material = file
    const url = URL.createObjectURL(file)
    let map: T.Texture | undefined
    const controller = new AbortController()
    const opts = { signal: controller.signal }
    let image: HTMLImageElement | undefined
    let media: HTMLVideoElement | undefined
    this.release = () => {
      controller.abort()
      this.screen.project()
      map?.dispose()
      if (media) {
        media.pause()
        media.removeAttribute('src')
        media.load()
      }
      image?.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
    const fail = (text: string) => {
      if (opts.signal.aborted) return
      this.release?.()
      this.release = undefined
      this.video = this.source = this.material = undefined
      this.loaded = false
      this.error = text
      this.update()
    }
    const frame = (texture: T.Texture, w: number, h: number) => {
      if (opts.signal.aborted) return
      this.source = image ?? media
      map = texture
      map.colorSpace = T.SRGBColorSpace
      // loadeddata already has a decoded frame. A movie paused before the
      // next video frame callback would otherwise keep a black texture.
      map.needsUpdate = true
      this.screen.project(map, w / h)
      this.loaded = true
      this.update()
    }
    if (still.test(file.name)) {
      const photo = (image = new Image())
      photo.addEventListener(
        'load',
        () => {
          frame(new T.Texture(photo), photo.naturalWidth, photo.naturalHeight)
        },
        opts,
      )
      photo.addEventListener('error', () => fail('图片无法读取，请换一张。'), opts)
      photo.src = url
    } else {
      const video = (media = this.video = document.createElement('video'))
      video.playsInline = true
      video.preload = 'auto'
      video.volume = this.volume
      video.muted = this.muted
      video.addEventListener(
        'loadeddata',
        () => {
          if (!video.videoWidth && audio.test(file.name)) {
            this.loaded = true
            this.update()
            return
          }
          if (!video.videoWidth || !video.videoHeight) return fail('没有可显示的视频画面，请选择其他影片。')
          if (!map) frame(new T.VideoTexture(video), video.videoWidth, video.videoHeight)
        },
        opts,
      )
      video.addEventListener('error', () => fail('无法解码这个文件，请换用 H.264 的 MP4 或 WebM。'), opts)
      for (const event of ['play', 'pause', 'ended', 'timeupdate', 'durationchange', 'seeked', 'volumechange'])
        video.addEventListener(event, this.update, opts)
      video.src = url
      this.play()
    }
    this.update()
  }
  private play() {
    const video = this.video
    if (!video) return
    this.error = ''
    void video.play().catch((e: unknown) => {
      if (this.video !== video || (e instanceof DOMException && e.name === 'AbortError')) return
      this.error = '播放尚未开始，请点击播放按钮。'
      this.update()
    })
  }
  toggle() {
    const video = this.video
    if (!video) return
    if (video.paused || video.ended) this.play()
    else video.pause()
  }
  pause() {
    this.video?.pause()
  }
  seek(seconds: number) {
    const video = this.video
    if (video && Number.isFinite(video.duration))
      video.currentTime = Math.max(0, Math.min(video.duration, seconds))
  }
  sound(volume: number, muted: boolean) {
    this.volume = Math.max(0, Math.min(1, volume))
    this.muted = muted
    if (this.video) {
      this.video.volume = this.volume
      this.video.muted = this.muted
    }
    this.update()
  }
}
