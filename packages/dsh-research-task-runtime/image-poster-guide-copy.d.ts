export const imagePosterTemplate: 'steady-horizon'
export const imagePosterArtwork: 'efund-index-bridge'
export const imagePosterGuideCopy: Record<'zh' | 'en', {
  template: string; subtitle: string; prompt: string; title: string; description: string; intro: string; reply: string
}>
export function imagePosterLayerPlan(layers: unknown, locale: 'zh' | 'en'):
  { imageKey: number; edits: { key: number; patch: { text: string } }[] } | undefined
