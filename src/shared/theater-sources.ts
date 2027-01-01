import type { CanvasRead } from './image-factory-canvas'
import type { BoardGesture, BoardPosition } from '../../packages/digital-efund/src/projection-link'

// Native handles stay in the preload. The installed scene receives temporary keys,
// display names and the raster of the requested page only.
export type TheaterSource = 'sessions' | 'knowledge' | 'received' | 'cloud'
export type TheaterKind =
  | 'conversation'
  | 'presentation'
  | 'notes'
  | 'spreadsheet'
  | 'research'
  | 'image-factory'
  | 'digital-office'
  | 'knowledge'
  | 'cloud'
export type TheaterRef = { kind: TheaterKind; id: string }
export type TheaterItem = TheaterRef & { title: string; group: string; detail?: string; updatedAt: number }
export type TheaterBlock = { label?: string } & ({ text: string } | { rows: string[][] })
export type TheaterMaterial =
  | { kind: 'document'; blocks: TheaterBlock[] }
  | { kind: 'research'; token: string; count: number }
  | { kind: 'image-factory'; content: CanvasRead }
  | { kind: 'media'; name: string; bytes: Uint8Array }
  | { kind: 'pdf'; name: string; bytes: Uint8Array; notes?: string[]; visibleNotes?: string[]; version?: string }

export type TheaterBoardAction = BoardGesture | { type: 'start'; dark: boolean } | { type: 'close' }
export type TheaterBoardFrame = { position: BoardPosition; jpeg?: Uint8Array }
export interface TheaterCollection {
  list(source: TheaterSource, query?: string, offset?: number): Promise<{ items: TheaterItem[]; next?: number }>
  read(ref: TheaterRef): Promise<TheaterMaterial>
  board?(token: string, action: TheaterBoardAction): Promise<TheaterBoardFrame | undefined>
}
