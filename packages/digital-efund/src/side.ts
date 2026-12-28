import { timeline } from './chat-timeline'
import { esc } from './collaboration'
import type { ChatHistory, ChatWelcome } from './chat-history'
import { standIns } from './identity'
import { portrait } from './portraits'

const feed = document.getElementById('room-feed')!
const empty = document.getElementById('empty')!
const faces = empty.querySelector('.team-faces')!
const heading = empty.querySelector('strong')!
const hint = empty.querySelector('span')!
const prompts = {
  map: ['想和谁聊聊？', '点击地图上的分身开始对话'],
  room: ['想让大家一起做什么？', '直接发消息，或用 @ 指定分身'],
  preview: ['场景对话', '大家的消息会显示在这里'],
} as const
let previousFaces = ''

function welcome({ mode, faces: [center, left, right] }: ChatWelcome) {
  const [title, subtitle] = prompts[mode]
  if (heading.textContent !== title) heading.textContent = title
  if (hint.textContent !== subtitle) hint.textContent = subtitle
  // Local illustrations fill gaps in the artwork only. They are never
  // members, clickable contacts or candidates for an @ mention.
  const artwork = [left ?? standIns[3]!, center ?? standIns[0]!, right ?? standIns[1]!]
  const key = JSON.stringify(artwork)
  if (previousFaces !== key) {
    previousFaces = key
    faces.innerHTML = artwork.map(portrait).join('')
  }
}
const rows = new Map<string, { node: HTMLElement; html: string }>()
let follow = true
let revision = -1

// Follow incoming messages only while the reader is at the bottom. Keep
// existing bubbles and text selections in place when other people reply.
feed.addEventListener('scroll', () => {
  if (feed.clientHeight) follow = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 40
}, { passive: true })
new ResizeObserver(() => {
  if (follow && feed.clientHeight) feed.scrollTop = feed.scrollHeight
}).observe(feed)

function render({ self, lines }: ChatHistory, next: number) {
  if (next < revision) return
  if (next !== revision) {
    revision = next
    follow = true
    rows.clear()
    feed.replaceChildren()
  }
  empty.hidden = !!lines.length
  const say = timeline(self)
  const live = new Set(lines.map(line => line.key))
  for (const [key, row] of rows) {
    if (live.has(key)) continue
    row.node.remove()
    rows.delete(key)
  }
  let cursor = feed.firstElementChild
  for (const line of lines) {
    const html = say({
      ...line, caption: '',
      tail: line.note ? '<small class="caution">' + esc(line.note) + '</small>' : undefined,
    })
    let row = rows.get(line.key)
    if (!row) {
      row = { node: document.createElement('div'), html: '' }
      row.node.className = 'chat-entry'
      rows.set(line.key, row)
    }
    if (html !== row.html) {
      row.node.innerHTML = html
      row.html = html
    }
    if (row.node !== cursor) feed.insertBefore(row.node, cursor)
    cursor = row.node.nextElementSibling
  }
  if (follow) feed.scrollTop = feed.scrollHeight
}

window.addEventListener('odyssey:office-history', event => {
  const data = (event as CustomEvent<{ history: ChatHistory; revision: number; welcome?: ChatWelcome }>).detail
  if (data.revision < revision) return
  if (data.welcome && !data.history.lines.length) welcome(data.welcome)
  render(data.history, data.revision)
})
