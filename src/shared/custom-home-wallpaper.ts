export const customWallpaperEffects = ['drift', 'ascii', 'glow'] as const
export type CustomWallpaperEffect = typeof customWallpaperEffects[number]
export type CustomWallpaperId = `custom-${string}`

export const customWallpaperNameLimit = 36
export const customWallpaperPromptLimit = 1200
export const customWallpaperImageLimit = 2_000_000
export const customWallpaperThumbnailLimit = 96_000
export const customWallpaperJpegPrefix = 'data:image/jpeg;base64,'
export const currentAsciiLayout = 'sparse' as const

export type CustomWallpaper = {
  id: CustomWallpaperId
  name: string
  effect: CustomWallpaperEffect
  thumbnail: string
  asciiLayout?: 'spaced' | typeof currentAsciiLayout
}

export type CustomWallpaperDraft = Omit<CustomWallpaper, 'id'> & { image: string }
export type CustomWallpaperGeneration = { prompt: string; image?: string }
export type CustomWallpaperStorage = {
  list(): Promise<CustomWallpaper[]>
  read(id: CustomWallpaperId): Promise<string | null>
  generate(input: CustomWallpaperGeneration, signal: AbortSignal): Promise<string>
  save(draft: CustomWallpaperDraft): Promise<CustomWallpaper | null>
  remove(id: CustomWallpaperId): Promise<boolean>
}

export function isCustomWallpaperId(value: unknown): value is CustomWallpaperId {
  return typeof value === 'string' && /^custom-[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(value)
}

export function isCustomWallpaperEffect(value: unknown): value is CustomWallpaperEffect {
  return customWallpaperEffects.includes(value as CustomWallpaperEffect)
}
