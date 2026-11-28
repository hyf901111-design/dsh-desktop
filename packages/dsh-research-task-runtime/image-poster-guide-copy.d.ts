export const imagePosterTemplate: 'efund-active-prism'
export const imagePosterArtwork: 'blueprint-city'
export const imagePosterGuideCopy: Record<'zh' | 'en', {
  template: string; prompt: string; title: string; intro: string; reply: string
}>
export const imagePosterText: readonly (readonly [readonly [string, string], readonly [string, string]])[]
export function imagePosterLayerPlan(layers: unknown, locale: 'zh' | 'en'):
  { imageKey: number; edits: { key: number; patch: { text: string } }[] } | undefined
