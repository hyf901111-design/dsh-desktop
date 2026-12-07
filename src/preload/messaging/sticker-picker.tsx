import React, { useEffect, useId, useRef, useState } from 'react'
import { MESSAGING_ATTACHMENT_LIMIT, MESSAGING_STICKER_COUNT, MESSAGING_STICKER_SIZE,
  type MessagingSticker, type MessagingStickerImage } from '../../shared/messaging'
import { MessagingIcon } from './icons'
import { stickerPacks } from './sticker-packs'

const emoji = ['😀', '😊', '😂', '👍', '🙏', '🎉', '❤️', '👏', '🙌', '👌', '🤔', '👀', '💪', '✨', '✅', '🚀', '📌', '💡', '👋', '🙇']
const tabs = [{ id: 'emoji', name: '常用' }, ...stickerPacks, { id: 'custom', name: '自定义' }] as const
type Tab = typeof tabs[number]['id']
const tabIds = tabs.map(item => item.id)

export type StickerLibrary = {
  list: () => Promise<MessagingSticker[]>
  save: (image: MessagingStickerImage) => Promise<MessagingSticker>
  remove: (id: string) => Promise<unknown>
  send: (image: MessagingStickerImage) => void
}

async function compressSticker(file: File): Promise<MessagingStickerImage> {
  if (!file.size || file.size > MESSAGING_ATTACHMENT_LIMIT) throw Error('请选择 20 MB 以内的图片。')
  const bitmap = await createImageBitmap(file).catch(() => { throw Error('无法读取这张图片。') })
  try {
    const scale = Math.min(1, MESSAGING_STICKER_SIZE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw Error('无法压缩这张图片。')
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', 0.88))
    if (!blob || blob.type !== 'image/webp') throw Error('无法压缩这张图片。')
    const name = file.name.replace(/\.[^.]+$/u, '').trim().slice(0, 80) || '自定义表情'
    return { name, bytes: new Uint8Array(await blob.arrayBuffer()) }
  } finally {
    bitmap.close()
  }
}

function StickerTile({ name, src, disabled, send }: {
  name: string; src?: string; disabled: boolean; send: () => void
}) {
  return <button type="button" className="im-sticker-tile" title={name} disabled={disabled} onClick={send}>
    {src && <img src={src} alt="" draggable={false} />}<span>{name}</span>
  </button>
}

function CustomTile({ sticker, disabled, send, remove }: {
  sticker: MessagingSticker; disabled: boolean; send: () => void; remove: () => void
}) {
  const [src, setSrc] = useState<string>()
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([new Uint8Array(sticker.bytes)], { type: 'image/webp' }))
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [sticker.bytes])
  return <div className="im-custom-sticker">
    <StickerTile name={sticker.name} src={src} disabled={disabled} send={send} />
    <button type="button" className="im-sticker-remove" title={`移除 ${sticker.name}`} aria-label={`移除 ${sticker.name}`}
      disabled={disabled} onClick={remove}><MessagingIcon name="close" /></button>
  </div>
}

export function StickerPicker({ library, insertEmoji, report, dismiss, busy }: {
  library: StickerLibrary; insertEmoji: (emoji: string) => void; report: (message: string) => void;
  dismiss: () => void; busy: boolean
}) {
  const [tab, setTab] = useState<Tab>('emoji')
  const [slide, setSlide] = useState<'next' | 'previous'>()
  const [items, setItems] = useState<MessagingSticker[]>()
  const [working, setWorking] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  const pack = stickerPacks.find(item => item.id === tab)
  const failed = (error: unknown, fallback: string) => report(error instanceof Error ? error.message : fallback)

  function select(next: Tab) {
    if (next !== tab) setSlide(tabIds.indexOf(next) > tabIds.indexOf(tab) ? 'next' : 'previous')
    setTab(next)
    if (next !== 'custom' || items || working) return
    setWorking(true)
    void library.list().then(setItems, error => failed(error, '暂时无法读取自定义表情。')).finally(() => setWorking(false))
  }

  async function add(file: File) {
    setWorking(true)
    try {
      const saved = await library.save(await compressSticker(file))
      setItems(previous => [saved, ...(previous ?? [])])
    } catch (error) {
      failed(error, '无法添加这张表情。')
    } finally {
      setWorking(false)
    }
  }

  async function remove(stickerId: string) {
    setWorking(true)
    try {
      await library.remove(stickerId)
      setItems(previous => previous?.filter(item => item.id !== stickerId))
    } catch (error) {
      failed(error, '无法移除这张表情。')
    } finally {
      setWorking(false)
    }
  }

  function sendPackItem(name: string, src: string) {
    const base64 = src.slice(src.indexOf(',') + 1)
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0))
    library.send({ name, bytes })
  }

  return <div className="im-popover im-emojis" aria-label="表情" ref={panel} onKeyDown={event => {
    if (event.key === 'Escape') { event.stopPropagation(); dismiss(); return }
    if (!(event.target instanceof HTMLButtonElement) || event.target.getAttribute('role') !== 'tab') return
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const direction = event.key === 'ArrowRight' ? 1 : -1
    const next = (tabIds.indexOf(tab) + direction + tabs.length) % tabs.length
    select(tabIds[next]!)
    panel.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus()
  }}>
    <div className="im-sticker-tabs" role="tablist" aria-label="表情分类">
      {tabs.map(item => <button type="button" role="tab" key={item.id} id={`${id}-${item.id}`} aria-selected={item.id === tab}
        aria-controls={`${id}-panel`} tabIndex={item.id === tab ? 0 : -1} onClick={() => select(item.id)}>
        {'icon' in item && <img src={item.icon} alt="" draggable={false} />}{item.name}
      </button>)}
    </div>
    <div key={tab} role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`} className="im-sticker-scroll" data-slide={slide}>
      {tab === 'emoji' ? <div className="im-emoji-grid">
        {emoji.map(item => <button key={item} type="button" aria-label={item} disabled={busy} onClick={() => insertEmoji(item)}>{item}</button>)}
      </div> : <div className="im-sticker-grid">
        {pack?.items.map(item => <StickerTile key={item.name} {...item} disabled={busy || working}
          send={() => sendPackItem(item.name, item.src)} />)}
        {tab === 'custom' && <>
          <button type="button" className="im-sticker-tile im-sticker-add" disabled={busy || working || (items?.length ?? 0) >= MESSAGING_STICKER_COUNT}
            onClick={() => input.current?.click()}><MessagingIcon name="plus" /><span>添加图片</span></button>
          <input ref={input} type="file" accept="image/*" hidden onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void add(file)
          }} />
          {items?.map(item => <CustomTile key={item.id} sticker={item} disabled={busy || working}
            send={() => library.send(item)} remove={() => void remove(item.id)} />)}
        </>}
      </div>}
    </div>
  </div>
}
