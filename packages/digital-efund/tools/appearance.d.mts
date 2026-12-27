export type Appearance = {
  v: 1
  gender: number
  hair: number
  hairColor: number
  skin: number
  face: number
  eyes: number
  brows: number
  smile: number
  glasses: number
  build: number
  height: number
  outfit: number
  jacket: number
  trousers: number
  freckles: boolean
  beard: boolean
  earrings: boolean
}
export function readAppearance(value: unknown): Appearance | undefined
export const outfitCount: number
export function readVoice(value: unknown): string | undefined
export function primaryName(owner?: string): string
