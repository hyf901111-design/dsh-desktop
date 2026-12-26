import type { Appearance } from './appearance.mjs'
export type Figure = { id: string; character: string; appearance?: Appearance }
export type PortraitView = 'loop' | 'hair' | 'outfit'
export function appearanceFor(person: Figure): Appearance
export function seedOf(id: string): number
export const skinColors: number[]
export const hairColors: number[]
export const jacketColors: number[]
export const trouserColors: number[]
export function renderThumbnail(person: Figure, view: PortraitView): string
export function fallbackFace(person: Figure, view?: PortraitView): string
export function createPreview(canvas: HTMLCanvasElement, person: Figure, closeUp: boolean, bottomInset?: number): {
  update(value: Figure): void
  zoom(detail: number): void
  rotate(angle: number): void
  dispose(): void
}
export function cachedThumbnail(key: string): string | undefined
export function portraitKey(person: Figure, view: PortraitView): string
export function requestThumbnail(person: Figure, view: PortraitView, done: (image: string) => void): void | (() => void)
