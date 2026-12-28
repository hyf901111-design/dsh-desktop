// The map and the live cutaways share one district. Instantiate repeated
// park furniture and foliage in small patches so the lens can cull whole groves.
import * as T from 'three'
import { horizon } from './community-sky.mjs'
import { district } from './community-scene.mjs'
import { facade, theaterCanopy } from './community-buildings.mjs'
import { Kit } from '../src/kit'
import { plaza, envelope, glazing, tintEave } from '../src/theater-shell'
import { theaterArt } from '../src/theater-art'
import plan from '../assets/venues/community.json'
import poster from '../assets/town-mascot.webp'

function batchGarden(scene) {
  const batches = new Map()
  scene.updateMatrixWorld(true)
  const inverse = scene.matrixWorld.clone().invert()
  const local = new T.Matrix4()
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
      batch.setMatrixAt(i, local.multiplyMatrices(inverse, item.matrixWorld))
      batch.setColorAt(i, item.material.color)
      item.removeFromParent()
    })
    scene.add(batch)
  }
}

// One screen-space coverage mask per lot, shared by the roof, glazing and
// paving. The backdrop's soft filter resolves the mask without exposing the
// insides of buildings or requiring a second pass over the neighbourhood.
function fadeLot(lot) {
  const coverage = { value: 1 }
  const finishes = new Map()
  lot.traverse((part) => {
    if (!part.isMesh) return
    part.castShadow = false
    if (!finishes.has(part.material)) {
      const finish = part.material.clone()
      finish.onBeforeCompile = (shader) => {
        shader.uniforms.lotCoverage = coverage
        shader.fragmentShader =
          'uniform float lotCoverage;\n' +
          shader.fragmentShader.replace(
            '#include <clipping_planes_fragment>',
            `#include <clipping_planes_fragment>
           if (lotCoverage < 1. && fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715)))) >= lotCoverage) discard;`,
          )
      }
      finishes.set(part.material, finish)
    }
    part.material = finishes.get(part.material)
  })
  return coverage
}

// Use the same closed facade, lobby elevation and wall alignment for the
// live neighbourhood and the offline map's per-pixel occlusion passes.
export function mountShell(lot, name, site, surfaces, night) {
  const model =
    name === 'theater'
      ? Kit.build('剧院外景', surfaces, (k) => {
          plaza(k)
          envelope(k, theaterArt(), glazing(), tintEave(surfaces.metal.clone(), Number(night)))
          theaterCanopy(k, night)
        })
      : facade(name, surfaces, night).model
  const plot = new T.Group()
  plot.position.y = 0.214
  plot.scale.setScalar(site.scale)
  model.position.set(-(site.centerX ?? 0), 0.51 + (site.rise ?? 0), -site.center)
  plot.add(model)
  lot.add(plot)
  return model
}

export function neighbourhood(surfaces, night) {
  const cover = new T.TextureLoader().load(poster)
  cover.colorSpace = T.SRGBColorSpace
  const { scene, lots, bulletin, fountain } = district(night, 1536, { cover })
  bulletin.removeFromParent()
  fountain.group.removeFromParent()
  // Keep each base separate from the static garden. The map's shadow-only
  // blocks must not leave an imprint on the grass after a building recedes.
  for (const lot of Object.values(lots)) {
    lot.removeFromParent()
    for (const part of [...lot.children]) if (part.material?.colorWrite === false) part.removeFromParent()
    batchGarden(lot)
  }
  batchGarden(scene)
  scene.add(bulletin, fountain.group)
  horizon(scene, night)
  const buildings = {}
  for (const [name, site] of Object.entries(plan.sites)) {
    const lot = lots[name]
    const model = mountShell(lot, name, site, surfaces, night)
    scene.add(lot)
    lot.updateMatrixWorld(true)
    const height = new T.Box3().setFromObject(model).max.y - 0.214
    buildings[name] = { lot, model, height, coverage: fadeLot(lot) }
  }
  scene.updateMatrixWorld(true)
  scene.matrixWorldAutoUpdate = false
  const sharedMaps = new Set(
    Object.values(surfaces)
      .flat()
      .map((material) => material?.map),
  )
  function dispose() {
    const assets = new Set()
    scene.traverse((item) => {
      if (item.isDirectionalLight) item.shadow.dispose()
      if (item.isInstancedMesh) item.dispose()
      if (!item.isMesh) return
      assets.add(item.geometry)
      assets.add(item.material)
      if (item.material.map && !sharedMaps.has(item.material.map)) assets.add(item.material.map)
    })
    for (const asset of assets) asset.dispose()
  }
  return { scene, buildings, bulletin, fountain, dispose, night }
}
