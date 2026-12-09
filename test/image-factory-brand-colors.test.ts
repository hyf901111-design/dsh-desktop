import { expect, it } from 'vitest'
import sharp from 'sharp'
import { brandArtworkIds, type BrandArtworkLayer, type BrandArtworkId } from '../src/shared/image-factory-canvas'
import { brandArtwork, brandArtworkSource, brandColorParts, withBrandColor } from '../src/preload/image-factory/brand-artwork'

const layer = (asset: BrandArtworkId): BrandArtworkLayer => ({ id:'original', kind:'brand', asset, x:0, y:0, width:1, height:1 })
const svg = (source: string) => decodeURIComponent(source.slice(source.indexOf(',') + 1))

it('uses the original source for every untouched template and only changes the chosen color of a brand layer', () => {
  for (const asset of brandArtworkIds) {
    const original = layer(asset)
    const parts = brandColorParts(original)
    expect(parts.map(part => part.key)).toEqual(asset.startsWith('container-') ? ['mark','background'] : ['mark'])
    expect(parts[0]!.label).toEqual(asset.startsWith('graphic-') ? ['图形','Graphic'] : ['标识','Logo'])
    expect(brandArtworkSource(original)).toBe(brandArtwork[asset].src)
    const recolored = withBrandColor(original,'mark','#DC4827')
    expect(recolored.colors).toEqual({mark:'#dc4827'})
    expect(brandColorParts(recolored).map(part => part.color)).toEqual(['#dc4827', ...parts.slice(1).map(part => part.defaultColor)])
    expect(brandArtworkSource({...recolored,x:.25} as BrandArtworkLayer)).toBe(brandArtworkSource(recolored))
    expect(withBrandColor(recolored,'mark','#DC4827')).toBe(recolored)
    expect(withBrandColor(original,'mark','url(https://invalid.test)')).toBe(original)
    expect(brandArtworkSource(original)).toBe(brandArtwork[asset].src)
    const reset = withBrandColor(recolored,'mark',parts[0]!.defaultColor)
    expect(reset).toEqual(original)
    expect(brandArtworkSource(reset)).toBe(brandArtwork[asset].src)
    if (!asset.startsWith('container-')) expect(withBrandColor(original,'background','#f0f0f0')).toBe(original)
  }
})

it('preserves vector outlines and independently recolors both opaque pixel regions of both container variants', async () => {
  for (const asset of ['container-left','container-right-white'] as const) {
    const original = layer(asset), mark = withBrandColor(original,'mark','#ff0000')
    const tinted = withBrandColor(mark,'background','#00ff00')
    const originalSvg = svg(brandArtworkSource(original)), newSvg = svg(brandArtworkSource(tinted))
    expect(newSvg.match(/<path d="[^"]+"\/>/gu)).toEqual(originalSvg.match(/<path d="[^"]+"\/>/gu))
    const image = await sharp(Buffer.from(newSvg)).resize(600,204).ensureAlpha().raw().toBuffer()
    let red = 0, green = 0
    for (let p = 0; p < image.length; p += 4) {
      if (image[p] === 255 && image[p+1] === 0 && image[p+2] === 0) red++
      if (image[p] === 0 && image[p+1] === 255 && image[p+2] === 0) green++
    }
    expect(red).toBeGreaterThan(2000)
    expect(green).toBeGreaterThan(50000)
    const resetBackground = withBrandColor(tinted,'background',brandColorParts(original)[1]!.defaultColor)
    expect(resetBackground).toEqual(mark)
    expect(brandArtworkSource(resetBackground)).toBe(brandArtworkSource(mark))
  }
})
