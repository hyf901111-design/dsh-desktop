// The map and the live cutaways share one district. Instantiate repeated
// park furniture and foliage in small patches so the lens can cull whole groves.
import * as T from 'three'
import { district } from './community-scene.mjs'
import { facade, theaterCanopy } from './community-buildings.mjs'
import { Kit } from '../src/kit'
import { plaza, envelope, glazing } from '../src/theater-shell'
import { theaterArt } from '../src/theater-art'
import plan from '../assets/venues/community.json'

function batchGarden(scene) {
  const batches = new Map()
  scene.updateMatrixWorld(true)
  scene.traverse((item) => {
    if (!item.isMesh || !item.material.colorWrite) return
    const { x, z } = new T.Vector3().setFromMatrixPosition(item.matrixWorld)
    const material = item.material.map ? item.material.id : item.material.type
    const key = [item.geometry.id, material, item.castShadow, Math.floor(x / 34), Math.floor(z / 34)].join('/')
    if (!batches.has(key)) batches.set(key, [])
    batches.get(key).push(item)
  })
  for (const items of batches.values()) {
    if (items.length < 2) continue
    const first = items[0]
    const material = first.material.clone()
    material.color.set(0xffffff)
    const batch = new T.InstancedMesh(first.geometry, material, items.length)
    batch.castShadow = first.castShadow
    batch.receiveShadow = first.receiveShadow
    items.forEach((item, i) => {
      batch.setMatrixAt(i, item.matrixWorld)
      batch.setColorAt(i, item.material.color)
      item.removeFromParent()
    })
    scene.add(batch)
  }
}

export function neighbourhood(surfaces, night) {
  const { scene } = district(night, 1536)
  batchGarden(scene)
  scene.background = new T.Color(night ? 0x29374a : 0xafcbb7)
  const buildings = {}
  for (const [name, site] of Object.entries(plan.sites)) {
    const model =
      name === 'theater'
        ? Kit.build('剧院外景', surfaces, (k) => {
            plaza(k)
            envelope(k, theaterArt(), glazing())
            theaterCanopy(k, night)
          })
        : facade(name, surfaces, night).model
    // The park already casts stable proxy shadows for all four sites.
    model.traverse((part) => {
      part.castShadow = false
    })
    const plot = new T.Group()
    plot.position.set(site.x, 0.214, site.z)
    plot.rotation.y = site.turn
    plot.scale.setScalar(site.scale)
    model.position.set(-(site.centerX ?? 0), 0.51, -site.center)
    plot.add(model)
    scene.add(plot)
    buildings[name] = model
  }
  scene.updateMatrixWorld(true)
  scene.matrixWorldAutoUpdate = false
  const shared = new Set(Object.values(surfaces).flat())
  function dispose() {
    const assets = new Set()
    scene.traverse((item) => {
      if (item.isDirectionalLight) item.shadow.dispose()
      if (item.isInstancedMesh) item.dispose()
      if (!item.isMesh) return
      assets.add(item.geometry)
      if (!shared.has(item.material)) {
        assets.add(item.material)
        if (item.material.map) assets.add(item.material.map)
      }
    })
    for (const asset of assets) asset.dispose()
  }
  return { scene, buildings, dispose, night }
}
