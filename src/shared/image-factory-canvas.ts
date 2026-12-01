import {validImageOutputSize as validCanvasSize} from '../../packages/dsh-research-task-runtime/image-output-size.js'
export {validCanvasSize}

export const canvasFonts = [
  { family: 'system-ui', label: '系统默认', english: 'System' },
  { family: 'Source Han Sans CN', label: '思源黑体', english: 'Source Han Sans', asset: { file: 'SourceHanSansCN.woff2', weight: '250 900' } },
  { family: 'STHeiti_YFD', label: '易方达华文黑体', english: 'E Fund STHeiti', asset: { file: 'STHeiti_YFD.ttf', weight: '400' } },
  { family: 'ZCOOL XiaoWei', label: '站酷小薇', english: 'ZCOOL XiaoWei', asset: { file: 'ZCOOLXiaoWei.ttf', weight: '400' } },
  { family: 'Montserrat', label: 'Montserrat', english: 'Montserrat', asset: { file: 'Montserrat.ttf', weight: '100 900' } },
  { family: 'Archivo Black', label: 'Archivo Black', english: 'Archivo Black', asset: { file: 'ArchivoBlack.ttf', weight: '400' } },
  { family: 'Playfair Display', label: 'Playfair Display', english: 'Playfair Display', asset: { file: 'PlayfairDisplay.ttf', weight: '400 900' } },
  { family: 'PingFang SC', label: '苹方', english: 'PingFang SC' },
  { family: 'Songti SC', label: '宋体', english: 'Songti SC' },
  { family: 'Arial', label: 'Arial', english: 'Arial' },
  { family: 'Georgia', label: 'Georgia', english: 'Georgia' },
  { family: 'Menlo', label: 'Menlo', english: 'Menlo' },
] as const

export const canvasImageTypes = ['image/png', 'image/jpeg', 'image/webp'] as const
export type CanvasImageType = typeof canvasImageTypes[number]
export const maximumCanvasLayers = 100
export const maximumCanvasImageBytes = 36 * 1024 * 1024
export const canvasUuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u

export type CanvasScope = string | null
export type ImageFactoryTaskTab = { scope: CanvasScope; title?: string; pinned?: boolean; temporary?: true }
export type TextLayer = {
  id: string; groupId?: string; rotation?: number; kind: 'text'; text: string; x: number; y: number; width: number
  fontSize: number; family: typeof canvasFonts[number]['family']; weight: number
  align: 'left' | 'center' | 'right'; color: string
}
export const brandArtworkIds = ['logo-blue', 'logo-white', 'container-left', 'container-right',
  'container-left-white', 'container-right-white', 'graphic-top', 'graphic-bottom', 'graphic-top-bright', 'graphic-bottom-bright'] as const
export type BrandArtworkId = typeof brandArtworkIds[number]
type OverlayBounds = { id: string; groupId?: string; rotation?: number; x: number; y: number; width: number; height: number }
export type BrandColorPart = 'mark' | 'background'
export type BrandArtworkColors = Partial<Record<BrandColorPart, string>>
const markParts = ['mark'] as const
const containerParts = ['mark', 'background'] as const
export const brandColorPartKeys = (asset: BrandArtworkId): readonly BrandColorPart[] =>
  asset.startsWith('container-') ? containerParts : markParts
export const validBrandColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/iu.test(value)
export type BrandArtworkLayer = OverlayBounds & { kind: 'brand'; asset: BrandArtworkId; colors?: BrandArtworkColors }
export type ShapeLayer = OverlayBounds & { kind: 'shape'; color: string }
export type BrandOverlay = BrandArtworkLayer | ShapeLayer

export type ImageLayerFrame = { x: number; y: number; width: number; height: number }
export type StoredImageLayer = { id: string; kind: 'image'; assetId: string; mediaType: CanvasImageType; frame?: ImageLayerFrame; rotation?: number; paintedRegions?: PaintedRegion[] }
export type PaintedRegion = { x: number; y: number }[]
export type StoredCanvas = {
  version: 1; id: string; title: string; width: number; height: number; layers: (StoredImageLayer | TextLayer | BrandOverlay)[]
  originalSize?: { width: number; height: number }
  aiWatermark?: true
  editedInSession?: true
}
export type CanvasImage = { data: Uint8Array; mediaType: CanvasImageType }
export type CanvasRead = { epoch: number; canvas?: StoredCanvas; image?: CanvasImage }
export type CanvasWrite = { epoch: number; scope: CanvasScope; canvas: StoredCanvas; image?: Uint8Array }
export interface CanvasStorage {
  read(scope: CanvasScope): Promise<CanvasRead>
  write(value: CanvasWrite): Promise<void>
  adopt(sessionId: string, epoch: number): Promise<boolean>
}

export function validCanvasScope(value: unknown): value is CanvasScope {
  return value === null || typeof value === 'string' && /^[A-Za-z0-9_-]{1,256}$/u.test(value)
}
