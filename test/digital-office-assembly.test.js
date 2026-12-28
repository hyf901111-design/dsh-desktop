import { expect, it } from 'vitest'
import * as T from 'three'
import { styles } from '../src/shared/town-decor'
import { Avenue } from '../packages/digital-efund/src/hills-kit'
import { pathsToDoors, terrace } from '../packages/digital-efund/src/hills-park'
import { garden, shell } from '../packages/digital-efund/src/hills-villas'
import { construction, buildSeconds } from '../packages/digital-efund/src/hills-construction'
import { plotFor } from '../packages/digital-efund/src/hills-plan'
import { homeDesign, houseZ } from '../packages/digital-efund/src/home-design'
import { outerAddresses } from '../packages/digital-efund/tools/home-lots.mjs'

it('六种新房施工完成时与常驻模型的构件和边界一致，施工材质不影响邻居', () => {
  const street = {
    stone: new T.MeshLambertMaterial(),
    light: new T.MeshBasicMaterial(),
    shade: new T.MeshBasicMaterial({ opacity: 0.42 }),
    glow: new T.MeshBasicMaterial({ opacity: 0.44 }),
    dispose() {},
  }
  // Count only rendered instances. The scaffolding and barriers may still
  // exist just before disposal, but must no longer be visible.
  function extent(group) {
    group.updateMatrixWorld(true)
    const box = new T.Box3()
    let count = 0
    group.traverseVisible((node) => {
      if (!(node instanceof T.InstancedMesh)) return
      // Transform the actual pieces before taking the bounds. Rotating an
      // entire instance batch's bounding box overstates its world extent.
      node.geometry.computeBoundingBox()
      const world = new T.Matrix4()
      for (let i = 0; i < node.count; i++) {
        node.getMatrixAt(i, world)
        world.premultiply(node.matrixWorld)
        box.union(node.geometry.boundingBox.clone().applyMatrix4(world))
      }
      count += node.count
    })
    return { box, count }
  }
  for (const [i, [style]] of styles.entries()) {
    const lot = i % 2 ? outerAddresses[i * 7] : i * 21 + 1
    const plot = plotFor(lot)
    const home = { id: 'owner', mine: true, owner: '屋主', name: '分身', character: 'helen', lot }
    const y = terrace(plot)
    const center = new T.Vector3(plot.x + Math.sin(plot.yaw) * houseZ, y + 0.14, plot.z + Math.cos(plot.yaw) * houseZ)
    const design = homeDesign(home.id, lot, 1, { style })
    const city = new Avenue(true, street)
    const yard = city.at(plot.x, y, plot.z, plot.yaw)
    pathsToDoors(yard, plot)
    garden(yard, design)
    shell(yard.at(0, 0.14, houseZ), design)
    const built = extent(city.finish())
    const rig = construction({ design, home, plot, center }, true, street)
    rig.update(1.33)
    expect(extent(rig.root).count).toBeLessThan(built.count)
    expect(street.stone.clippingPlanes).toBeNull()
    expect(street.light.color.getHex()).toBe(0xffffff)
    expect(street.glow.opacity).toBe(0.44)
    rig.update(buildSeconds)
    const final = extent(rig.root)
    expect(final.count).toBe(built.count)
    expect(final.box.min.distanceTo(built.box.min)).toBeLessThan(0.001)
    expect(final.box.max.distanceTo(built.box.max)).toBeLessThan(0.001)
    rig.dispose()
    city.dispose()
  }
})
