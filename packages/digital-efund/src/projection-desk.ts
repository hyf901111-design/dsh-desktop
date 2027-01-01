import * as T from 'three'
import { focusControl } from './desktop'
import type { BoardPosition, ProjectionItem, ProjectionLink } from './projection-link'
import { projectedBoard } from './projected-board'
import { mountPicker } from './projection-picker'
import { lecternReading } from './lectern-reading'
import type { Projector } from './projector'
import { screen } from './theater-plan'
import css from './projection.css?raw'

const graphic = (d: string) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="' +
  d +
  '"/></svg>'
const left = graphic('M14 4 6 12l8 8 2-2-6-6 6-6z')
const right = graphic('M10 4 18 12l-8 8-2-2 6-6-6-6z')
const expand = graphic('M3 3h7v2H5v5H3zm11 0h7v7h-2V5h-5zM3 14h2v5h5v2H3zm16 0h2v7h-7v-2h5z')
const collapse = graphic('M3 8h5V3h2v7H3zm11-5h2v5h5v2h-7zM3 14h7v7H8v-5H3zm11 0h7v2h-5v5h-2z')
const cross = graphic('M5 6.5 6.5 5l5.5 5.5L17.5 5 19 6.5 13.5 12l5.5 5.5-1.5 1.5-5.5-5.5L6.5 19 5 17.5l5.5-5.5z')
type Book = { id: string; title: string; count: number; index: number; cue?: string; board?: BoardPosition }

export function mountProjectionDesk(
  root: HTMLElement,
  link: ProjectionLink,
  player: Projector,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  dismiss: () => void,
  message: (text: string) => void,
  redraw: () => void,
  onDrop: () => boolean | Promise<boolean>,
) {
  const style = document.createElement('style')
  style.textContent = css
  root.append(style)
  root.dataset.clientProjection = ''
  const find = <E extends HTMLElement = HTMLButtonElement>(id: string) => root.querySelector<E>('#' + id)!
  const pane = find<HTMLElement>('film-list')
  const picker = mountPicker(pane, link, open)
  root.insertAdjacentHTML(
    'beforeend',
    '<div id="project-opening" role="status" hidden><span></span><button aria-label="取消加载">' +
      cross +
      '</button></div>' +
      '<div id="screen-reader" role="region" aria-label="放大阅读" hidden></div>' +
      '<div id="page-deck" role="group" aria-label="放映控制台" hidden>' +
      '<span id="book-title"></span><button id="page-prev" aria-label="上一页" title="上一页（←）">' +
      left +
      '</button>' +
      '<label><input id="page-jump" aria-label="跳至页码" inputmode="numeric" maxlength="5" autocomplete="off" />' +
      '<span id="page-total"></span></label>' +
      '<button id="page-next" aria-label="下一页" title="下一页（→）">' +
      right +
      '</button>' +
      '<button id="page-expand"></button><button id="page-end" title="结束放映" aria-label="结束放映">' +
      cross +
      '</button>' +
      '</div>',
  )
  const loading = find<HTMLElement>('project-opening')
  const deck = find<HTMLElement>('page-deck'),
    reading = find<HTMLElement>('screen-reader')
  const back = find('page-prev'),
    next = find('page-next'),
    zoom = find('page-expand')
  const input = find<HTMLInputElement>('page-jump'),
    total = find('page-total')
  let book: Book | undefined
  let cancelOpen: (() => void) | undefined
  let board: ReturnType<typeof projectedBoard> | undefined
  let external = false
  let desired = 0,
    operation = 0,
    turning = false
  let photo: HTMLImageElement | undefined
  const narrator = lecternReading(link, deck, signal, message, () => book?.board ? undefined : book,
    async () => { if (book && !turning) await turn(book.index + 1, true) },
    () => turning || !loading.hidden)

  function full(visible: boolean) {
    if (book?.board?.menuOpen) board?.dismiss()
    reading.hidden = !visible
    root.toggleAttribute('data-reading', visible)
    reading.removeAttribute('data-zoom')
    zoom.setAttribute('aria-label', (zoom.title = visible ? '退出放大阅读' : '放大阅读'))
    zoom.innerHTML = visible ? collapse : expand
    redraw()
  }
  function refresh() {
    narrator.refresh()
    deck.hidden = !book
    root.toggleAttribute('data-research-board', !!book?.board)
    root.toggleAttribute('data-board-pointing', !!book?.board?.pointing)
    if (!book) return
    const live = !!book.board
    back.setAttribute('aria-label', live ? '上一组件' : '上一页')
    next.setAttribute('aria-label', live ? '下一组件' : '下一页')
    back.title = back.getAttribute('aria-label') + '（←）'
    next.title = next.getAttribute('aria-label') + '（→）'
    input.setAttribute('aria-label', live ? '跳至组件' : '跳至页码')
    if (book.board) {
      deck.style.setProperty('--board-offset', 100 * book.board.top + '%')
      deck.style.setProperty('--board-size', 100 * book.board.fraction + '%')
    }
    find('book-title').textContent = find('book-title').title = book.title
    back.disabled = desired <= 0
    next.disabled = desired >= book.count - 1
    if (document.activeElement !== input) input.value = String(book.index + 1)
    input.disabled = book.count < 2
    total.textContent = '/ ' + book.count
    input.style.width = Math.max(2, String(book.count).length + 0.8) + 'ch'
    deck.setAttribute('aria-busy', String(desired !== book.index))
    const unit = live ? ' 个组件' : ' 页'
    deck.setAttribute('aria-label', '放映控制台，第 ' + (book.index + 1) + unit + '，共 ' + book.count + unit)
    root.dataset.page = String(book.index + 1)
  }
  function releasePage() {
    if (photo) URL.revokeObjectURL(photo.src)
    photo = undefined
    reading.replaceChildren()
  }
  function cancel() {
    cancelOpen?.()
    cancelOpen = undefined
    narrator.stop()
    operation++
    if (!loading.hidden) void link.project({ op: 'close', book: '' }).catch(() => {})
    loading.hidden = true
  }
  function end() {
    board?.close()
    board = undefined
    cancel()
    if (book) void link.project({ op: 'close', book: book.id }).catch(() => {})
    book = undefined
    // The player notifies both screens synchronously, even when the owner
    // has gone back to a seat. Drop the private page before that callback.
    if (external) player.end()
    external = false
    turning = false
    releasePage()
    full(false)
    delete root.dataset.page
    refresh()
  }
  function error(err: unknown) {
    message(err instanceof Error ? err.message : '暂时无法放映，请重试。')
  }
  async function decode(blob: Blob) {
    const image = new Image()
    image.alt = ''
    image.draggable = false
    image.src = URL.createObjectURL(blob)
    try {
      await image.decode()
    } catch {
      URL.revokeObjectURL(image.src)
      throw Error('此图片格式暂时无法放映。')
    }
    return image
  }
  function present(image: HTMLImageElement, boardPage?: Blob) {
    player.page(image, boardPage)
    releasePage()
    photo = image
    reading.append(image)
    reading.scrollTop = reading.scrollLeft = 0
    refresh()
  }
  function follow(target: Book) {
    board = projectedBoard(link, target.id, canvas, reading, () => last, async (position, page, pendingJump) => {
      const image = page && await decode(page)
      if (target !== book) {
        if (image) URL.revokeObjectURL(image.src)
        return
      }
      const prev = target.board
      target.board = position
      target.index = position.index
      if (!pendingJump) desired = position.index
      if (image) present(image, page)
      else if (prev?.top !== position.top || prev.fraction !== position.fraction || prev.index !== position.index ||
          prev.pointing !== position.pointing) refresh()
    }, err => {
      if (book !== target) return
      end()
      error(err)
    })
  }
  async function open(item: ProjectionItem, automatic = false) {
    dismiss()
    cancel()
    const ticket = operation
    loading.hidden = false
    loading.querySelector('span')!.textContent = '正在准备 ' + item.title
    try {
      const result = await link.project({ op: 'open', key: item.key, keep: book?.id })
      if (ticket !== operation) {
        if (result.kind === 'book') void link.project({ op: 'close', book: result.id }).catch(() => {})
        return
      }
      if (automatic && (result.kind !== 'book' || result.board || !result.count || !result.cue?.trim())) {
        if (result.kind === 'book') void link.project({ op: 'close', book: result.id }).catch(() => {})
        throw Error(result.kind === 'book' && !result.board ? '第 1 页缺少备注。' : '请选择带有逐页备注的演示文稿。')
      }
      if (result.kind === 'media') {
        loading.hidden = true
        end()
        external = true
        player.open(result.file)
      } else if (result.kind === 'book') {
        const image = await decode(result.page).catch((err) => {
          void link.project({ op: 'close', book: result.id }).catch(() => {})
          throw err
        })
        if (ticket !== operation) {
          URL.revokeObjectURL(image.src)
          void link.project({ op: 'close', book: result.id }).catch(() => {})
          return
        }
        loading.hidden = true
        cancelOpen = undefined
        end()
        book = { id: result.id, count: result.count, title: result.title, index: result.board?.index ?? 0,
          board:result.board, cue: result.cue }
        desired = book.index
        external = true
        present(image, result.board ? result.page : undefined)
        if (book.board) follow(book)
        return book
      }
    } catch (err) {
      if (automatic) throw err
      if (ticket === operation) error(err)
    } finally {
      if (ticket === operation) loading.hidden = true
    }
  }
  // Keep the previous page lit until its replacement decodes. When the user
  // holds an arrow, skip superseded requests instead of racing them.
  async function turn(to: number, auto = false) {
    const target = book
    if (!target || !loading.hidden) return
    desired = Math.min(target.count - 1, Math.max(0, to))
    if (board) {
      board.jump(desired)
      refresh()
      return
    }
    if (!auto && desired !== target.index) narrator.stop()
    refresh()
    if (turning) return
    turning = true
    narrator.refresh()
    try {
      while (book === target && desired !== target.index) {
        const index = desired
        const response = await link.project({ op: 'page', book: target.id, index })
        if (book !== target || desired !== index) continue
        if (response.kind !== 'page') throw Error('页面暂时不可用。')
        const image = await decode(response.page)
        if (book !== target || desired !== index) {
          URL.revokeObjectURL(image.src)
          continue
        }
        target.index = index
        target.cue = response.cue
        present(image)
      }
    } catch (err) {
      if (book === target) {
        desired = target.index
        refresh()
        error(err)
      }
    } finally {
      if (book === target) turning = false
      narrator.refresh()
    }
  }
  const focus = () => focusControl(canvas)
  back.onclick = () => {
    focus()
    void turn(desired - 1)
  }
  next.onclick = () => {
    focus()
    void turn(desired + 1)
  }
  zoom.onclick = () => {
    full(reading.hidden)
    focus()
  }
  find('page-end').onclick = () => {
    end()
    focus()
  }
  loading.querySelector('button')!.onclick = () => {
    cancel()
    focus()
  }
  input.onfocus = () => input.select()
  input.onblur = () => {
    if (!book) return
    const page = Number(input.value.trim())
    input.value = String(book.index + 1)
    if (Number.isInteger(page) && page > 0 && page <= book.count) void turn(page - 1)
  }
  reading.onclick = () => {
    if (board) return
    reading.toggleAttribute('data-zoom')
    if (reading.hasAttribute('data-zoom')) reading.scrollLeft = (reading.scrollWidth - reading.clientWidth) / 2
  }
  function key(event: KeyboardEvent) {
    if (event.key === 'Escape' && !loading.hidden) {
      cancel()
      return true
    }
    if (!book || !pane.hidden || !find('seat-map').hidden) return false
    if (event.target === input && (event.key === 'Enter' || event.key === 'Escape')) {
      if (event.key === 'Escape') input.value = String(book.index + 1)
      focus()
      return true
    }
    if ((event.target as HTMLElement)?.closest('input, textarea, [contenteditable]')) return false
    if (board && book.board?.menuOpen && event.key === 'Escape') {
      board.dismiss()
      return true
    }
    if (board && ['ArrowUp','ArrowDown','PageUp','PageDown'].includes(event.key)) {
      const distance = event.key.startsWith('Page') ? .88 : .14
      board.scroll(event.key.endsWith('Up') ? -distance : distance)
      return true
    }
    if (!reading.hidden && (event.key === 'f' || event.key === 'F' || event.key === '0')) {
      if (!event.repeat) full(false)
      return true
    }
    switch (event.key) {
      case 'Escape':
        if (reading.hidden) return false
        full(false)
        break
      case 'ArrowRight':
      case 'PageDown':
        void turn(desired + 1)
        break
      case 'ArrowLeft':
      case 'PageUp':
        void turn(desired - 1)
        break
      case ' ':
        if ((event.target as HTMLElement)?.closest('button')) return false
        if (!event.repeat) void turn(desired + (event.shiftKey ? -1 : 1))
        break
      case 'Home':
        void turn(0)
        break
      case 'End':
        void turn(book.count - 1)
        break
      default:
        return false
    }
    return true
  }
  function reset() {
    end()
    picker.reset()
  }
  window.addEventListener(
    'odyssey:screen-drop',
    async (event) => {
      const item = (event as CustomEvent<ProjectionItem>).detail
      if (await onDrop() && !signal.aborted) void open(item)
    },
    { signal },
  )
  window.addEventListener('odyssey:office-session', reset, { signal })
  signal.addEventListener('abort', end, { once: true })

  const corners = [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ].map(
    ([x, y]) => new T.Vector3(screen.x + (x! * screen.width) / 2, screen.y + (y! * screen.height) / 2, screen.z),
  )
  const projected = new T.Vector3()
  let last: number[] = []
  function track(camera: T.Camera, visible: boolean, deskBounds?: number[]) {
    const points: number[] = []
    if (!reading.hidden) points.push(0, 0, 1, 0, 1, 1, 0, 1)
    else if (deskBounds) points.push(...deskBounds)
    else if (visible && camera.position.z > screen.z) {
      for (const point of corners) {
        projected.copy(point).project(camera)
        if (projected.z > 1 || projected.z < -1) {
          points.length = 0
          break
        }
        points.push((projected.x + 1) / 2, (1 - projected.y) / 2)
      }
    }
    if (last.length === points.length && points.every((n, i) => Math.abs(last[i]! - n) < 0.0004)) return
    link.screen(points)
    last = points
  }
  return {
    picker,
    narrator,
    get current() { return book },
    get loading() { return !loading.hidden },
    async present(item: ProjectionItem, stop: AbortSignal) {
      if (book || !loading.hidden) throw Error('已有放映正在进行。')
      stop.throwIfAborted()
      const cancelTalk = () => end()
      stop.addEventListener('abort', cancelTalk, { once: true })
      try {
        const opening = open(item, true)
        // Cancellation must release the lectern even if the host is still
        // rasterizing a large document. A late open is closed by its ticket.
        const cancelled = new Promise<never>((_, reject) => {
          cancelOpen = () => reject(Error('演示文稿加载已中断。'))
        })
        const selected = await Promise.race([opening, cancelled])
        stop.throwIfAborted()
        if (!selected) throw Error('演示文稿加载已中断。')
        await narrator.readAll()
        stop.throwIfAborted()
        return selected.count
      } finally {
        cancelOpen = undefined
        stop.removeEventListener('abort', cancelTalk)
      }
    },
    get board() { return board },
    end,
    key,
    track,
    reset() {
      reset()
      last = []
    },
    closeReader() {
      if (!reading.hidden) full(false)
    },
    read() {
      if (!book) return false
      full(true)
      return true
    },
  }
}
