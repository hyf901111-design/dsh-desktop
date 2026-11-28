export const imagePosterTemplate: 'efund-active-prism'
export const imagePosterArtwork: 'blueprint-city'
export const imagePosterReplayModel: {
  provider: 'sherlock-home-image-poster'; id: 'v1'; names: Record<'zh' | 'en', string>
}
export const imagePosterGuideCopy: Record<'zh' | 'en', {
  template: string; prompt: string; title: string; intro: string; reply: string
}>
export const imagePosterText: readonly (readonly [readonly [string, string], readonly [string, string]])[]
export function imagePosterLayerPlan(layers: unknown, locale: 'zh' | 'en'):
  { imageKey: number; edits: { key: number; patch: { text: string } }[] } | undefined
