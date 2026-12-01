import { WorkspaceSurfaceHost } from '../../src/preload/workspace-surface-host'
import { mountImageFactory } from '../../src/preload/image-factory/view'
import { installImageFactoryContext } from '../../scripts/lib/image-factory-native.mjs'
import { readImageFactoryContext } from '../../packages/dsh-research-task-runtime/image-factory-context.js'

// Only the account, persistence and model transport are simulated. The gallery,
// canvas editor, native chat admission and tool-result delivery are production code.
const sessionId = 'image-task-' + crypto.randomUUID()
const records = new Map()
const catalog = { current: sessionId, byId: { [sessionId]: { blank: true } } }
let taskTabs = { epoch: 1, tabs: [{ scope: sessionId, temporary: true }] }
const listListeners = new Set()
const chatListeners = new Set()
const chat = { order: [], nodes: new Map() }
let sent, replacement

function subscribe(listeners, callback) {
  listeners.add(callback)
  return () => listeners.delete(callback)
}
const session = {
  get sessionId() { return catalog.current },
  getSnapshot: () => ({ chat, running: false }),
  subscribe: callback => subscribe(chatListeners, callback),
  async prompt(parts) { sent = parts; return { ok: true } },
  async readAttachment() {
    return { ok: true, value: { data: replacement, attachment: { mediaType: 'image/png' } } }
  },
}
const sessions = {
  list: { getSnapshot: () => catalog, subscribe: callback => subscribe(listListeners, callback) },
  binding: id => catalog.byId[id] ? { session } : undefined,
  retainNoteSession(id) { catalog.byId[id].blank = false },
  async create({ sessionId }) { catalog.byId[sessionId] = { blank: true }; return sessionId },
  open(id) { catalog.current = id; listListeners.forEach(callback => callback()) },
}
const editor = mountImageFactory(document, new WorkspaceSurfaceHost(document), { storage: {
  async read(id) { return records.get(id) ?? { epoch: 1 } },
  async write({ scope, canvas, image }) {
    records.set(scope, { epoch: 1, canvas, image: image ? { data: image } : records.get(scope)?.image })
  },
  async adopt() { return false },
} })
const shell = { snapshot: { draft: '', occurrences: [], imageIds: [] } }
const binding = installImageFactoryContext({
  sessions, getInput: () => shell, getTaskWorkspace: () => 'demo', standaloneDirectory: async () => '/demo',
  taskStorage: {
    read: async () => taskTabs, write: async data => { taskTabs = { ...taskTabs, ...data } },
    hasCanvas: async id => records.has(id),
  },
})
editor.openInSession(sessionId)
const fixture = window.testImage = {
  stored: () => records.get(catalog.current)?.canvas.layers.map(({ kind, id, text, color, asset, assetId }) =>
    ({ kind, id, text, color, asset, assetId })),
  submitted: () => sent && { context: readImageFactoryContext(sent[0].text), imageCount: sent.filter(p => p.type === 'image').length },
  async complete() {
    const { context } = fixture.submitted()
    const imageLayer = context.targetLayers.find(layer => layer.kind === 'image')
    const png = document.createElement('canvas')
    png.width = 64
    png.height = 96
    const paint = png.getContext('2d')
    paint.fillStyle = '#117755'
    paint.fillRect(0, 0, png.width, png.height)
    const blob = await new Promise(resolve => png.toBlob(resolve))
    replacement = new Uint8Array(await blob.arrayBuffer())
    const art = { attachmentId: 'fixture-art', mediaType: 'image/png', bytes: blob.size, width: png.width, height: png.height }
    const receipt = { kind: 'odyssey-image-generation', ok: true, image: art, factory: { id: context.id, layerTarget: imageLayer.key } }
    const patches = context.targetLayers.filter(layer => layer.kind !== 'image').map(({ kind, key }) => {
      const patch = kind === 'text' ? { text: '黑客松主题 ' + key } : kind === 'shape' ? { color: '#116650' } : { asset: 'logo-blue' }
      return { type: 'text', text: JSON.stringify({ kind: 'odyssey-image-layer-edit', id: context.id, target: key, patch }) }
    })
    const roots = [
      { kind: 'tool-result', callId: 'layers', call: { name: 'image_edit_layer' }, content: patches },
      { kind: 'tool-result', callId: 'art', call: { name: 'image_generate' },
        content: [{ type: 'text', text: JSON.stringify(receipt) }, { type: 'image', attachment: art }] },
    ]
    chat.nodes.set('user', { kind: 'user', data: { content: sent } })
    chat.order.push('user')
    for (const root of roots) {
      chat.nodes.set(root.callId, { kind: 'tool-call', data: { root } })
      chat.order.push(root.callId)
    }
    chatListeners.forEach(callback => callback())
  },
}
document.querySelector('form').onsubmit = event => {
  event.preventDefault()
  const text = document.querySelector('textarea[name=prompt]').value
  binding.prompt(session, [{ type: 'text', text }], 'queue').catch(error => { fixture.submissionError = error.message })
}
