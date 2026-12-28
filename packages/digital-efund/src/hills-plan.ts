import { districtSize } from '../tools/home-lots.mjs'

export type Point = { x: number; z: number }
export type Plot = Point & { lot: number; band: number; yaw: number; gate: Point }
const { sin, cos, PI, atan2, hypot } = Math
export const workshopSite = { x: 25.4, z: 9.3, yaw: PI - .17 }
const paths: Point[][] = []
const plots: Plot[] = []

// A garden at the bottom of the valley, three winding hillside drives and
// two breaks for the roads up the hill. Do all surveying in world metres,
// independent of the roster, its order, and the size of the viewport.
function contour(t: number, band: number, offset: number): Point {
  const r = 36 + band * 44 + offset + 4.4*sin(3*t+.27*band) + 2.2*cos(2*t+band)
    + (1.1+band*1.2)*cos(5*t-.7*band) + 1.3*sin(t*7)
  return { x:(r*1.16*cos(t) + 5*band)*1.17, z:(r*sin(t) - band*4)*1.17 }
}
function crossing(band: number, end: number) {
  return end*PI - .28 + .22*sin(band*1.84+end)
}
export function distance(a: Point, b: Point) { return hypot(a.x-b.x,a.z-b.z) }
export const groundHeight = (x:number,z:number) => Math.max(0,-z-19)*.088 + Math.max(0,Math.abs(x)-35)*.037

for (let band=0; band<3; band++) {
  paths.push(Array.from({length:321},(_,i)=>contour(i*PI/160,band,0)))
  const counts = ([[8,14],[18,22],[27,31]] as const)[band]!
  for (let end=0;end<2;end++) {
    for (const side of [-1,1]) {
      // Arc length spacing keeps bends planted and the ends clear of junctions.
      const start=crossing(band,end)
      const stop=end===0 ? crossing(band,1) : crossing(band,0)+2*PI
      const samples=[start], lengths=[0]
      const at=(t:number)=>contour(t,band,side*11)
      for (let i=1;i<=256;i++) {
        const t=start+(stop-start)*i/256
        lengths.push(lengths[i-1]!+distance(at(t),at(samples[i-1]!)))
        samples.push(t)
      }
      const count=counts[side===1?1:0]
      const n=end===0?Math.floor(count/2):Math.ceil(count/2)
      const length=lengths[256]!
      const margin = band===0 && side===-1 ? 11 : 14
      for (let j=0;j<n;j++) {
        const s=margin+(length-2*margin)*(j+.5)/n
        const k=lengths.findIndex(v=>v>=s)
        const fraction=(s-lengths[k-1]!)/(lengths[k]!-lengths[k-1]!)
        const t=samples[k-1]!+(samples[k]!-samples[k-1]!)*fraction
        let {x,z}=contour(t,band,side*(11.45+.52*sin(37*t)))
        const gate=contour(t,band,0)
        const yaw=atan2(gate.x-x,gate.z-z)+.075*sin(12*t)
        // Set the terrace back from a tight bend by its nearest front
        // corner. Center clearance alone can leave a wall on the pavement.
        for(const edge of [-6.05,6.05]) {
          const corner={x:x+edge*cos(yaw)+5.95*sin(yaw),z:z-edge*sin(yaw)+5.95*cos(yaw)}
          const clearance=Math.min(...paths[band]!.map(p=>distance(corner,p)))
          if(clearance<4) {
            x-=(4-clearance)*sin(yaw)
            z-=(4-clearance)*cos(yaw)
          }
        }
        plots.push({x,z,gate,lot:0,yaw,band})
      }
    }
  }
}
for (const end of [0,1]) {
  const points=[]
  for (let i=0;i<=100;i++) {
    const band=i/50
    const t=crossing(band,end)
    points.push(contour(t,band,0))
  }
  for(let i=1;i<=110;i++) points.push(contour(crossing(2,end)+.18*sin(i/35),2,2*i))
  paths.push(points)
}
// Fill the lakeside and both sides of the nearest street first. Even a
// two-person organisation arrives looking at neighbours, not a vacant hill.
const entrance={x:16,z:37}
plots.sort((a,b)=>a.band-b.band||distance(a,entrance)-distance(b,entrance))
plots.forEach((p,i)=>{p.lot=i+1})
export const hillside={paths,plots}
export function plotFor(lot: number) { return plots[(lot-1)%districtSize]! }
