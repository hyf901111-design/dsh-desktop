import { factoryDescriptionGlyphs, factoryGlyphSvg, factoryLibraryGlyphs } from '../../../packages/dsh-research-task-runtime/app-factory-icon-subjects.js'
import { legacyFactoryIconLabels, legacyFactoryVehiclePaths } from './legacy-icon-library'

function filledFactoryIcon(...paths: string[]): string {
  return 'data:image/svg+xml,' + encodeURIComponent(factoryGlyphSvg(...paths))
}

const entryForGlyph = ([label, ...paths]: readonly [string, ...string[]]) => ({ label, icon: filledFactoryIcon(...paths) })
export const factoryIconLibrary: readonly { label: string; icon: string }[] = factoryLibraryGlyphs.map(entryForGlyph)
const currentIconsByLabel = new Map([...factoryIconLibrary, ...factoryDescriptionGlyphs.map(entryForGlyph)].map(entry => [entry.label, entry.icon]))
export const factorySubjectIcon = (label: string) => currentIconsByLabel.get(label)

const previousVehicleLabels = new Map(legacyFactoryVehiclePaths.map(([label, ...paths]) => [filledFactoryIcon(...paths), label]))

export function currentFactoryLibraryIcon(icon: string): string {
  const label = legacyFactoryIconLabels.get(icon) ?? previousVehicleLabels.get(icon)
  return label ? factorySubjectIcon(label) ?? icon : icon
}
