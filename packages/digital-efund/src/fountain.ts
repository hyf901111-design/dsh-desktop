import * as T from 'three'
import plan from '../assets/venues/community.json'
import { baseZ, pool as basin } from './fountain-stone'
import { random } from './kit'
import { spout, spoutAxis, stoneMascot } from './fountain-mascot'

export const fountainTitle = '猿力浇灌'
export const surfaceY = basin.y,
  impactZ = 1.42
// Match the tangent at the outlet while keeping the landing point in the pool.
const fall = spout.y - surfaceY + (impactZ - spout.z) * (spoutAxis.y / spoutAxis.z)

// One ballistic curve drives the stone nozzle, the stream and the little
// glints on the map. Its last point is inside the pool, in front of the feet.
export function jet(t: number, target = new T.Vector3()) {
  return target.set(
    0,
    T.MathUtils.lerp(spout.y, surfaceY, t) + fall * t * (1 - t),
    T.MathUtils.lerp(spout.z, impactZ, t),
  )
}

class WaterArc extends T.Curve<T.Vector3> {
  constructor() {
    super()
  }
  getPoint(t: number, target?: T.Vector3) {
    return jet(t, target)
  }
}

export function plazaFountain(night: boolean) {
  const group = new T.Group()
  const { x, z, turn } = plan.fountain
  group.name = '广场 · ' + fountainTitle
  group.position.set(x, 0, z)
  group.rotation.y = turn
  group.add(stoneMascot(night))
  // Contact under the two stone feet is part of the close model too,
  // independent of the cached plaza's directional shadow.
  const contact = new T.Mesh(
    new T.PlaneGeometry(5.7, 5.7).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 ground;
        void main(){
          ground=position.xz;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 ground;
        void main(){
          float bowl=length((ground-vec2(0.,${basin.z}))*vec2(1.,1.29))-1.91;
          float foot=length((ground-vec2(0.,${baseZ}))*vec2(1.,1.49))-1.38;
          float d=max(0.,min(bowl,foot));
          gl_FragColor=vec4(.022,.028,.043,.39*exp(-8.5*d)+.14*exp(-4.*d));
          #include <colorspace_fragment>
        }`,
    }),
  )
  contact.position.y = 0.27
  group.add(contact)
  const clock = { value: 0 }
  function water(fragment: string) {
    return new T.ShaderMaterial({
      uniforms: { elapsed: clock, night: { value: Number(night) }, impact: { value: impactZ } },
      vertexShader: `
        varying vec2 tex;
        varying vec3 pos, eye, n;
        void main(){
          vec4 view = modelViewMatrix*vec4(position,1.);
          n = normalMatrix*normal;
          eye = -view.xyz;
          pos = position;
          tex = uv;
          gl_Position = projectionMatrix*view;
        }`,
      fragmentShader: `
        varying vec2 tex;
        varying vec3 pos, eye, n;
        uniform float elapsed, night, impact;
        void main(){
          ${fragment}
          #include <colorspace_fragment>
        }`,
    })
  }
  const pool = new T.Mesh(
    new T.CircleGeometry(1, 96).rotateX(-Math.PI / 2),
    water(`
    vec2 p=pos.xz;
    float r=length(p);
    float d=length(p*vec2(${basin.x},${basin.depth}) - vec2(0.,impact-${basin.z}));
    float caustic=sin(p.x*11.+elapsed)*cos(p.y*9.-elapsed*.74);
    float pulse=sin(d*33.-elapsed*9.+caustic*.37);
    float rings=pow(max(0.,pulse),4.)*exp(-d*1.58);
    float wave=sin(r*17.-elapsed*1.9+caustic*.74+.24*cos(p.x*17.));
    float edge=1.-smoothstep(.81,1.0,r);
    float reflected=pow(max(0.,wave),10.);
    vec3 clear=mix(vec3(.038,.48,.54),vec3(.017,.305,.43),night);
    vec3 col=clear*(.51+.49*edge+wave*.062+caustic*.06);
    col*=.65+.35*smoothstep(-1.,.12,p.y);
    col+=vec3(.31,.85,.88)*(.064*reflected+.43*rings+1.23*exp(-d*11.));
    col+=vec3(.05,.43,.58)*night*(exp(-abs(r-.88)*12.));
    gl_FragColor=vec4(col,1.);
  `),
  )
  pool.position.set(0, surfaceY, basin.z)
  pool.scale.set(basin.x, 1, basin.depth)
  const stream = new T.Mesh(
    new T.TubeGeometry(new WaterArc(), 90, 0.033, 12, false),
    water(`
    float fresnel=pow(1.-abs(dot(normalize(n),normalize(eye))),1.4);
    float shimmer=sin(tex.x*76.-elapsed*17.+cos(tex.y*12.5664));
    float glints=pow(.5+.5*shimmer,4.);
    float line=pow(abs(dot(normalize(n),normalize(vec3(-.46,.3,1.)))),12.);
    vec3 tint=mix(vec3(.072,.55,.72),vec3(.052,.42,.62),night);
    vec3 col=mix(tint,vec3(.85,1.,1.),.8*fresnel+.36*glints+.69*line);
    gl_FragColor=vec4(col,1.);
  `),
  )
  group.add(pool, stream)
  const rng = random(167)
  const spray = new T.InstancedMesh(new T.SphereGeometry(1, 7, 5), new T.MeshBasicMaterial({ color: 0xe2fcff }), 64)
  spray.frustumCulled = false
  spray.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const seeds = Array.from({ length: spray.count }, () => ({
    offset: rng(),
    speed: 0.73 + rng() * 0.69,
    angle: rng() * 2 * Math.PI,
    height: rng(),
    size: 0.006 + 0.013 * rng(),
  }))
  const matrix = new T.Matrix4(),
    pos = new T.Vector3()
  group.add(spray)
  function step(time: number) {
    clock.value = time
    seeds.forEach(({ offset, speed, angle, height, size }, i) => {
      const t = (time * speed + offset) % 1,
        a = Math.sin(Math.PI * t)
      if (i < 24) {
        jet(0.21 + 0.79 * t, pos)
        pos.x += a * (0.021 + height * 0.052) * Math.cos(angle)
        pos.z += a * 0.06 * Math.sin(angle)
      } else {
        const spread = (0.072 + height * 0.325) * t
        pos.set(
          spread * Math.cos(angle),
          surfaceY + (0.085 + 0.22 * height) * 4 * t * (1 - t),
          impactZ + spread * Math.sin(angle),
        )
      }
      const radius = size * Math.min(1, a * 3)
      spray.setMatrixAt(i, matrix.makeScale(radius, radius * (i < 24 ? 1.72 : 1.17), radius).setPosition(pos))
    })
    spray.instanceMatrix.needsUpdate = true
  }
  step(0)
  return { group, step }
}
