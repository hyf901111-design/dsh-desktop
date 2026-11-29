// CRT retains its approved Figma fill. Regenerate captured previews with
// scripts/capture-home-theme-previews.mjs.
import type { ReactBitsThemeId } from './home-reactbits-renderer'
import crt_warp_light from './home-theme-assets/react-bits/crt-warp-light.jpg?inline'
import crt_warp_dark from './home-theme-assets/react-bits/crt-warp-dark.jpg?inline'
import dither_light from './home-theme-assets/react-bits/dither-light.jpg?inline'
import dither_dark from './home-theme-assets/react-bits/dither-dark.jpg?inline'
import galaxy_light from './home-theme-assets/react-bits/galaxy-light.png?inline'
import galaxy_dark from './home-theme-assets/react-bits/galaxy-dark.png?inline'
import letter_glitch_light from './home-theme-assets/react-bits/letter-glitch-light.png?inline'
import letter_glitch_dark from './home-theme-assets/react-bits/letter-glitch-dark.png?inline'
import plasma_light from './home-theme-assets/react-bits/plasma-light.png?inline'
import plasma_dark from './home-theme-assets/react-bits/plasma-dark.png?inline'
import line_waves_light from './home-theme-assets/react-bits/line-waves-light.png?inline'
import line_waves_dark from './home-theme-assets/react-bits/line-waves-dark.png?inline'
import ghost_fibers_light from './home-theme-assets/react-bits/ghost-fibers-light.png?inline'
import ghost_fibers_dark from './home-theme-assets/react-bits/ghost-fibers-dark.png?inline'

export const REACT_BITS_PREVIEWS: Record<ReactBitsThemeId, { light: string; dark: string }> = {
  'crt-warp': { light: crt_warp_light, dark: crt_warp_dark },
  'dither': { light: dither_light, dark: dither_dark },
  'galaxy': { light: galaxy_light, dark: galaxy_dark },
  'letter-glitch': { light: letter_glitch_light, dark: letter_glitch_dark },
  'plasma': { light: plasma_light, dark: plasma_dark },
  'line-waves': { light: line_waves_light, dark: line_waves_dark },
  'ghost-fibers': { light: ghost_fibers_light, dark: ghost_fibers_dark },
}
