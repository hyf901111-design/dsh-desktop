type FactoryGlyph = readonly [label: string, ...paths: string[]]
export const factoryLibraryGlyphs: readonly FactoryGlyph[]
export const factoryDescriptionGlyphs: readonly FactoryGlyph[]
export function factoryGlyphSvg(...paths: string[]): string
export function exactFactoryIconSubject(name: string): string | undefined
export function matchFactoryIconReference(description: string): { label: string; paths: string[] } | undefined
