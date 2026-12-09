import current from './compare-brand.svg?raw'
import legacy from './compare-brand-legacy.svg?raw'

const uri = (svg: string) => 'data:image/svg+xml,' + encodeURIComponent(svg.trim())
export const documentCompareIconSvg = current.trim()
export const documentCompareIcon = uri(current)
export const legacyDocumentCompareIcon = uri(legacy)
