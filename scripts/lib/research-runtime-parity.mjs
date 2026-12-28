import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

// The profile is staged before the app. A change between copies can silently
// alter rendering even though the local package version never changes.
export function verifyResearchRuntimeParity(resources) {
  const name = 'dsh-research-task-runtime'
  const roots = ['app/node_modules', 'sherlock-plugin-profile/modules', 'sherlock-plugin-profile/vendor']
  const copies = roots.map(tree => {
    const dir = path.join(resources, tree, name)
    // Only the runtime's own code and configuration. The profile also ships
    // declarations, and dependencies can be hoisted differently.
    const files = new Set(readdirSync(dir).filter(file => /\.(?:[cm]?js|json|css|svg)$/.test(file)))
    return { tree, dir, files }
  })
  const all = new Set(['package.json', 'composition-view.js', ...copies.flatMap(copy => [...copy.files])])
  for (const file of all) {
    for (const { tree, files } of copies) {
      if (!files.has(file)) throw new Error(`Research runtime missing ${file} in ${tree}/${name}`)
    }
    const app = readFileSync(path.join(copies[0].dir, file))
    for (const { dir, tree } of copies.slice(1)) {
      if (!app.equals(readFileSync(path.join(dir, file)))) {
        throw new Error(`Research runtime mismatch for ${file} between app and ${tree}. Rebuild the plugin profile and app together.`)
      }
    }
  }
}
