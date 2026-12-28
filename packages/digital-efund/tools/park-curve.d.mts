type Point = { x: number; z: number }
export function pathCurve(points: readonly (readonly number[])[]): {
  getLength(): number
  getPoints(divisions: number): Point[]
  getSpacedPoints(divisions: number): Point[]
  getPointAt(t: number): Point
  getTangentAt(t: number): Point
}
