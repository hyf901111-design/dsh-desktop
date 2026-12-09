import type React from 'react'
import type { createPortal } from 'react-dom'

type PreviewRuntime = {
  react: Pick<typeof React, 'createElement' | 'useEffect' | 'useRef' | 'useState' | 'Fragment'>
  portal: typeof createPortal
  css: string
}

export const IMAGE_PREVIEW_CSS: string
export function EworkImageLightbox(props: {
  src?: string
  alt?: string
  labels: { dialog: string; close: string }
  onClose: () => void
  index?: number
  total?: number
  onPrevious?: () => void
  onNext?: () => void
  onDownload?: () => void
  downloadName?: string
  children?: React.ReactNode
  runtime: PreviewRuntime
}): React.ReactPortal
export function EworkGalleryImage<Attachment extends { name?: string }>(props: {
  attachment: Attachment
  load: (attachment: Attachment) => Promise<string>
  release?: (url: string) => void
  initialSrc?: string
  labels: { image: string; loadFailed: string; loading: string }
  runtime: PreviewRuntime
}): React.ReactElement
