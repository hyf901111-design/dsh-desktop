import type { HomeThemeRenderer } from './home-theme-renderer'
import { createCrtWarpRenderer } from './home-reactbits-crt-pattern'
import { createDitherRenderer } from './home-reactbits-dither-chrome'
import { createGalaxyRenderer } from './home-galaxy-renderer'
import { createLetterGlitchRenderer } from './home-letter-glitch-renderer'
import { createPlasmaRenderer } from './home-plasma-renderer'
import { createLineWavesRenderer } from './home-line-waves-renderer'
import { createGhostFibersRenderer } from './home-ghost-fibers-renderer'

/** React Bits backgrounds and native renderers based on their public previews. */
const RENDERERS = {
  'crt-warp': createCrtWarpRenderer,
  dither: createDitherRenderer,
  galaxy: createGalaxyRenderer,
  'letter-glitch': createLetterGlitchRenderer,
  plasma: createPlasmaRenderer,
  'line-waves': createLineWavesRenderer,
  'ghost-fibers': createGhostFibersRenderer,
} as const

export type ReactBitsThemeId = keyof typeof RENDERERS
export const REACT_BITS_THEME_IDS = Object.keys(RENDERERS) as ReactBitsThemeId[]
export const isReactBitsTheme = (theme: string): theme is ReactBitsThemeId => Object.hasOwn(RENDERERS, theme)
export function createReactBitsRenderer(canvas: HTMLCanvasElement, theme: ReactBitsThemeId, options: { dark: boolean; thumbnail?: boolean; preview?: boolean }): HomeThemeRenderer | null {
  return RENDERERS[theme](canvas, options)
}
