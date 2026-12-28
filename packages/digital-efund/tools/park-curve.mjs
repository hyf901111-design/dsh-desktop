import { CatmullRomCurve3, Vector3 } from 'three'

// Park coordinates are horizontal (x,z) pairs. Use the same centripetal
// spline for the asset baker, the street scene and the 2D admin map.
export function pathCurve(points) {
  return new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)))
}
