import React, { useEffect, useRef, useState } from 'react'
import type { MessagingAttachment } from '../../shared/messaging'
import { IconButton, Modal, type ReadAttachment } from './components'

type Point = { x: number; y: number }
type Mark = { color: string; kind: 'pen' | 'rectangle'; points: Point[] }

export async function draftImagePng(file: MessagingAttachment, load: ReadAttachment, doc: Document) {
  const { bytes } = await load(file.id)
  if (!bytes) throw Error('本机没有可编辑的图片')
  const image = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: file.mime }))
  const canvas = doc.createElement('canvas')
  const scale = Math.min(1, 4096 / Math.max(image.width, image.height))
  canvas.width = Math.max(1, Math.round(image.width * scale))
  canvas.height = Math.max(1, Math.round(image.height * scale))
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  return canvas
}

export function canvasPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(value => {
    if (value) resolve(value)
    else reject(Error('无法生成图片'))
  }, 'image/png'))
}

export function DraftImageEditor({ file, load, close, replace }: {
  file: MessagingAttachment; load: ReadAttachment; close: () => void; replace: (blob: Blob) => Promise<boolean>
}) {
  const surface = useRef<HTMLCanvasElement>(null)
  const source = useRef<HTMLCanvasElement | undefined>(undefined)
  const strokes = useRef<Mark[]>([])
  const stroke = useRef<Mark | undefined>(undefined)
  const [tool, setTool] = useState<Mark['kind']>('rectangle')
  const [color, setColor] = useState('#f0615c')
  const [revision, setRevision] = useState(0)
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  function paint() {
    const canvas = surface.current
    const original = source.current
    const context = canvas?.getContext('2d')
    if (!canvas || !original || !context) return
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.drawImage(original, 0, 0)
    const marks = stroke.current ? [...strokes.current, stroke.current] : strokes.current
    for (const mark of marks) {
      const first = mark.points[0]
      const last = mark.points.at(-1)
      if (!first || !last) continue
      context.strokeStyle = mark.color
      context.lineJoin = 'round'
      context.lineCap = 'round'
      context.lineWidth = Math.max(2.5, canvas.width / 250)
      if (mark.kind === 'rectangle') context.strokeRect(first.x, first.y, last.x - first.x, last.y - first.y)
      else {
        context.beginPath()
        context.moveTo(first.x, first.y)
        for (const point of mark.points.slice(1)) context.lineTo(point.x, point.y)
        context.stroke()
      }
    }
  }

  useEffect(() => {
    const node = surface.current
    let active = true
    if (node) void draftImagePng(file, load, node.ownerDocument).then(canvas => {
      if (!active) return
      source.current = canvas
      node.width = canvas.width
      node.height = canvas.height
      paint()
      setReady(true)
    }).catch(() => { if (active) setError('这张图片暂时无法标注') })
    return () => { active = false; source.current = undefined }
  }, [file, load])

  function locate(event: React.PointerEvent<HTMLCanvasElement>): Point {
    const element = event.currentTarget
    const bounds = element.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(element.width, (event.clientX - bounds.left) * element.width / bounds.width)),
      y: Math.max(0, Math.min(element.height, (event.clientY - bounds.top) * element.height / bounds.height)),
    }
  }
  function complete() {
    const active = stroke.current
    stroke.current = undefined
    if (!active || active.points.length < 2) { paint(); return }
    strokes.current.push(active)
    setRevision(strokes.current.length)
    paint()
  }
  async function accept() {
    if (!surface.current || saving || !revision) return
    setSaving(true); setError('')
    try {
      if (await replace(await canvasPng(surface.current))) close()
      else setError('暂时无法替换原图')
    } catch {
      setError('暂时无法生成标注图片')
    } finally { setSaving(false) }
  }

  return <Modal name="标注图片" className="im-image-editor" dismiss={close}>
    <div className="im-image-toolbar" aria-label="图片标注工具">
      <IconButton icon="rectangle" label="矩形" aria-pressed={tool === 'rectangle'} onClick={() => setTool('rectangle')} />
      <IconButton icon="edit" label="画笔" aria-pressed={tool === 'pen'} onClick={() => setTool('pen')} />
      <IconButton icon="undo" label="撤销" disabled={!revision} onClick={() => { strokes.current.pop(); setRevision(strokes.current.length); paint() }} />
      <div className="im-image-colors" aria-label="标注颜色">
        {[['#f0615c', '红色'], ['#fac650', '黄色'], ['#288de8', '蓝色'], ['#f5f5f5', '白色']].map(([value, name]) => value && name &&
          <button type="button" key={value} aria-label={name} aria-pressed={color === value} title={name}
            style={{ backgroundColor: value }} onClick={() => setColor(value)} />)}
      </div>
    </div>
    <div className="im-image-canvas">
      <canvas ref={surface} aria-label={file.name} hidden={!ready}
        onPointerDown={event => {
          if (saving || event.button !== 0) return
          stroke.current = { color, kind: tool, points: [locate(event)] }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={event => {
          const active = stroke.current
          if (!active) return
          const point = locate(event)
          if (active.kind === 'pen') active.points.push(point)
          else active.points[1] = point
          paint()
        }}
        onPointerUp={complete}
        onPointerCancel={() => { stroke.current = undefined; paint() }} />
      {!ready && !error && <span role="status">正在加载图片…</span>}
    </div>
    {error && <p className="im-quiet" role="alert">{error}</p>}
    <footer>
      <button type="button" className="im-secondary" onClick={close}>取消</button>
      <button type="button" className="im-primary" disabled={saving || !revision} onClick={() => void accept()}>完成并替换</button>
    </footer>
  </Modal>
}
