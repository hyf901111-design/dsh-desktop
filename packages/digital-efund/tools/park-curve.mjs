// This module also serves the Workers-side address lookup. Import only
// the pure geometry classes, without WebGL loaders or a global manager.
import { CatmullRomCurve3 } from 'three/src/extras/curves/CatmullRomCurve3.js'
import { Vector3 } from 'three/src/math/Vector3.js'

// Park coordinates are horizontal (x,z) pairs. Use the same centripetal
// spline for the asset baker, the street scene and the 2D admin map.
export function pathCurve(points) {
  return new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)))
}
