import { Avenue, streetFinishes, type Builder } from './hills-kit'
import { cypress, jacaranda, lantern, palm } from './hills-villas'
import { marketLayer, workshop } from './hills-workshop'
import { hallBase, hallFocus } from './market-flight'
import { random, sides } from './kit'

// Share the foundation, stairs, front pots, lamps and cypresses with the
// actual town model. Only the roof and facade belong to the cutaway layer.
export function marketForecourt(yard: Builder) {
  workshop(yard)
  lantern(yard.at(5.918, 0, 6.71), 2.897)
  yard.light(5.918, 0.175, 6.71, 6.25, 6.3)
  cypress(yard.at(-9.47, 0, -1.12), 4.1)
  cypress(yard.at(-9.47, 0, 0.41), 3.2)
}

// A shallow depth-of-field pass around the market, in local metres. Keep
// the surrounding park small enough to draw with the hall's WebGL context.
export function marketGarden(night: boolean) {
  const finishes = streetFinishes()
  const avenue = new Avenue(night, finishes)
  const site = avenue.at(0, -hallBase, 0)
  marketForecourt(site)
  const lawn = night ? 0x395742 : 0x87a86b
  site.box(0, -0.16, 0, 250, 0.3, 230, lawn)
  site.box(0, 0, 0, 19.4, 0.052, 14.6, 0xbaae91)
  for (let i = -9; i <= 9; i++) site.box(i, 0.028, 6.37, 0.97, 0.012, 1.8, 0xd2c5ad)
  const street = site.at(0, 0, 10.64)
  street.box(0, 0.006, 0, 121, 0.07, 6.62, 0xc7b99c)
  street.box(0, 0.052, 0, 121, 0.035, 4.36, 0x929188)
  for (let i = -8; i <= 8; i++) street.box(i * 5.7, 0.082, 0, 1.26, 0.012, 0.095, 0xcac8ac)
  const rand = random(8179)
  for (const side of sides) {
    const bed = site.at(10.07 * side, 0, -0.28)
    bed.box(0, 0.113, 0, 1.15, 0.23, 12.77, 0xe4d8be)
    for (let i = -8; i <= 8; i++) {
      const z = i * 0.73
      bed.orb(0, 0.39, z, 0.51, 0.56 + rand() * 0.15, 0.62, i % 3 ? 0x456d46 : 0x61834e)
      if (i % 2) bed.orb(0.23 * side, 0.84, z, 0.22, 0.18, 0.23, i % 3 ? 0xf1ad94 : 0xffedbe)
    }
    lantern(bed.at(0, 0, -4.82), 3.35)
    lantern(street.at(side * 10.9, 0, -3.68), 3.46)
    palm(site.at(side * 12.9, 0, 3.18 + side), 5.34, side * 0.32)
    for (let i = 0; i < 14; i++) {
      const row = site.at(side * (11.45 + rand() * 16), 0, 5 - i * 2.57)
      if (i % 3) jacaranda(row, 3.9 + rand() * 4.3, i % 7 === 0)
      else cypress(row, 4.1 + rand() * 2.6)
    }
  }
  const path = site.at(0, 0, -10.94, -0.14)
  path.box(0, 0.016, 0, 72, 0.053, 2.54, 0xc7b99c)
  for (let i = -5; i <= 5; i++) {
    const x = i * 4.25
    const tree = path.at(x + rand(), 0, -4.7 - rand() * 3.3)
    jacaranda(tree, 4.65 + rand() * 2.54, i === 2)
    if (i % 2) lantern(path.at(x, 0, 1.59), 3.29)
    path.orb(x, 0.54, -1.74, 1.81, 0.94, 0.84, 0x486f51)
  }
  const root = avenue.finish()
  avenue.cutaway(marketLayer)
  return {
    root, width: 19.32, height: 13.7, focus: [0, hallFocus, 0] as [number, number, number],
    dispose() { avenue.dispose(); finishes.dispose() },
  }
}
