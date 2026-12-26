import * as T from 'three'
import { Kit, PI, sides } from './kit'
import { daylight } from './lighting'
import type { Surfaces } from './surfaces'
import { graphite, ivory, standbyScreen, theaterArt } from './theater-art'
import { aisleEdge, audience, bowl, ceiling, sideWall, stage } from './theater-hall'
import { foyer, lens, projectionRoom } from './theater-booth'
import { booth, levelAt, screen, stageX, theaterPlan, type CinemaSeat } from './theater-plan'

type View = { yaw: number; eye?: boolean }
function houseLights(scene: T.Scene, surfaces: Surfaces) {
  const ambient = new T.HemisphereLight(0xfff7ea, 0xafa6a2, 1.27)
  const key = new T.DirectionalLight(0xfff5e7, 1.213)
  key.position.set(3, 23, 7)
  key.castShadow = true
  key.shadow.mapSize.setScalar(2048)
  Object.assign(key.shadow.camera, { left: -15, right: 15, top: 16, bottom: -16, near: 0.1, far: 57 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.00013
  key.shadow.normalBias = 0.019
  const reflection = new T.DirectionalLight(0xc9deff, 1.14)
  reflection.position.set(-2.34, 6, -9.2)
  scene.add(ambient, key, reflection)
  const background = new T.Color()
  scene.background = background
  const wallLights: T.PointLight[] = []
  for (const side of sides)
    for (let j = 0; j < 3; j++) {
      const light = new T.PointLight(0xffe7ca, 1, 8.7)
      light.position.set(stageX + side * 5.683, 5.027 + 0.515 * j, -4.621 + 6.021 * j)
      wallLights.push(light)
      scene.add(light)
    }
  for (const z of [8.96, -4.992]) {
    const light = new T.PointLight(0xffe9d0, 14.7, 7.96)
    light.position.set(8.413, z > 0 ? 5.441 : 3.861, z)
    scene.add(light)
  }
  let ambientPower = 1,
    darkness = 0,
    inside = false
  function light(date: Date, eye = false, scheme?: 'dark' | 'light') {
    const k = daylight(date, scheme)
    background.copy(k.background)
    ambientPower = 1 - k.night * 0.336
    inside = eye
    surfaces.light.color.setScalar(0.876 + k.night * 0.186)
    return k.night >= 0.5
  }
  function update(showing: boolean, dt: number) {
    darkness = T.MathUtils.damp(darkness, showing ? 1 : 0, 3.8, dt)
    const amount = ambientPower * (1 - 0.715 * darkness)
    ambient.intensity = (inside ? 1.129 : 1.514) * amount
    key.intensity = (inside ? 0.48 : 1.804) * amount
    reflection.intensity = 0.548 + darkness * 0.129 + Number(inside) * 0.196
    for (const light of wallLights) light.intensity = (inside ? 11.39 : 9.7) * (1 - darkness * 0.873)
  }
  return { light, update }
}

// The cone is a very faint, additive volume. Fade out near the screen to
// preserve black bars and keep the film's original aspect ratio intact.
function projectorBeam() {
  const length = Math.hypot(screen.x - lens.x, screen.z - lens.z, screen.y - lens.y)
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    vertexShader: `varying float v;void main(){ v=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying float v;void main(){gl_FragColor=vec4(.52,.69,1.,.055*pow(v,3.));}`,
  })
  const cone = new T.Mesh(new T.CylinderGeometry(0.127, 3.656, length, 44, 1, true), mat)
  const start = new T.Vector3(lens.x, lens.y, lens.z)
  const end = new T.Vector3(screen.x, screen.y, screen.z)
  cone.position.copy(start).lerp(end, 0.5)
  cone.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), start.sub(end).normalize())
  cone.renderOrder = 1
  return cone
}

export function buildTheater(surfaces: Surfaces) {
  const scene = new T.Scene()
  scene.name = '方达剧院'
  const art = theaterArt()
  const layer = (name: string, draw: (k: Kit) => void) => {
    const group = Kit.build(name, surfaces, draw)
    scene.add(group)
    return group
  }
  layer('观众席与阶梯灯', (k) => bowl(k, art))
  layer('弧形木背观众席', audience)
  const proscenium = layer('发布台与嵌入式银幕', (k) => stage(k.at(stageX, 0, 0)))
  const walls = sides.map((side) => {
    const build = (high: boolean) =>
      layer('吸音墙与安全出口', (k) =>
        sideWall(k.at(stageX + side * 8.101, 0, 1.6, (-side * PI) / 2), art, side, high),
      )
    const cut = layer('过道边灯', (k) => aisleEdge(k.at(stageX, 0, 0), side))
    return { side, low: build(false), high: build(true), cut }
  })
  const roof = layer('弧形吸音吊顶与轨道灯', (k) => ceiling(k.at(stageX, 0, 0)))
  roof.traverse((o) => (o.castShadow = false))
  const lobby = layer('玻璃门厅与接待处', (k) => foyer(k, art))
  const control = layer('放映室', (k) => projectionRoom(k, art))
  // Keep the office minutes display attached to an invisible anchor; in the
  // cinema the discussion remains in chat and never replaces the feature.
  const north = new T.Group()
  north.visible = false
  scene.add(north)
  // Idle branding and selected media share one physical plane and one
  // sampler. A paused movie or a letterboxed still cannot show the logo.
  const standby = standbyScreen()
  // Skip the diorama's colour quantisation for subtitles and source colours,
  // while still testing depth against the actual audience and architecture.
  const feed = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      media: { value: standby as T.Texture },
      depth: { value: null },
      size: { value: new T.Vector2() },
      movie: { value: false },
    },
    vertexShader: `varying vec2 st;
      void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D media;
      uniform highp sampler2D depth;
      uniform vec2 size;
      uniform bool movie;
      varying vec2 st;
      void main(){
        // The scene depth is resolved at a lower resolution than the film.
        // Compare over the corresponding depth texel, including subsamples:
        // a fixed bias cuts horizontal gaps into the tilted overview screen.
        vec2 pitch=size/vec2(textureSize(depth,0));
        vec2 p=gl_FragCoord.xy/pitch;
        vec2 slope=vec2(dFdx(gl_FragCoord.z),dFdy(gl_FragCoord.z))*pitch;
        float center=gl_FragCoord.z+dot(slope,vec2(.5)-fract(p));
        float nearest=center-.5*(abs(slope.x)+abs(slope.y));
        if(nearest>texelFetch(depth,ivec2(p),0).r+.000002) discard;
        vec4 value=texture2D(media,st);
        // Video samples are stored as sRGB bytes. Images are decoded on upload.
        if(!movie)value=linearToOutputTexel(value);
        gl_FragColor=vec4(value.rgb*value.a,1.);
      }`,
  })
  const feature = new T.Mesh(new T.PlaneGeometry(screen.width, screen.height), feed)
  feature.name = '方达剧院银幕'
  feature.position.set(screen.x, screen.y, screen.z + 0.004)
  const marker = layer('我的座位', (k) => {
    for (const s of sides) {
      k.box(0.514 * s, 0.777, -0.013, 0.045, 0.04, 0.698, ivory, surfaces.light, 2.136)
      k.box(0.522 * s, 1.026, 0.463, 0.036, 0.63, 0.065, ivory, surfaces.light, 1.53)
    }
    k.box(0, 1.34, 0.462, 1.081, 0.04, 0.066, ivory, surfaces.light, 2.115)
  })
  marker.visible = false
  const beam = projectorBeam()
  scene.add(beam)
  const lights = houseLights(scene, surfaces)
  let showing = false
  const frontWall = layer('放映室门楣', (k) => {
    const a = k.at(booth.x, 0, booth.z - 2.839, PI)
    a.box(0, 2.39, 0, 4.688, 4.802, 0.087, graphite)
    a.face(0, 3.383, 0.057, 2.72, 0.721, art.booth, 0xffffff, 1.21)
  })
  const cinema = {
    project(texture?: T.Texture, ratio = 16 / 9) {
      showing = !!texture
      feed.uniforms.media.value = texture ?? standby
      feed.uniforms.movie.value = texture instanceof T.VideoTexture
      const scale = (ratio * screen.height) / screen.width
      feature.scale.set(Math.min(1, scale), Math.min(1, 1 / scale), 1)
    },
    get film() {
      return proscenium.visible ? feature : undefined
    },
    highlight(seat?: CinemaSeat) {
      marker.visible = !!seat
      if (!seat) return
      marker.position.set(seat.x, levelAt(seat.row), seat.z)
      marker.rotation.y = seat.yaw - PI
    },
    release() {
      standby.dispose()
      feature.geometry.dispose()
      feed.dispose()
    },
  }
  function cutaway({ eye = false, yaw }: View) {
    proscenium.visible = eye || Math.cos(yaw) > -0.093
    for (const { side, low, high, cut } of walls) {
      high.visible = eye
      low.visible = !eye && side * Math.sin(yaw) < -0.047
      cut.visible = !eye && !low.visible
    }
    roof.visible = eye
    lobby.visible = control.visible = !eye
    frontWall.visible = !eye && Math.cos(yaw) < -0.164
    beam.visible = showing && !eye && proscenium.visible
    return [proscenium, ...walls.map((w) => w.low), roof, frontWall].map((g) => Number(g.visible)).join('')
  }
  let previous = 0
  return {
    scene,
    surfaces,
    north,
    layout: { plan: theaterPlan },
    cutaway,
    light: lights.light,
    steam: [] as T.Vector3[],
    cinema,
    update(time: number) {
      lights.update(showing, Math.min(0.13, time - previous))
      previous = time
    },
  }
}
export type Cinema = ReturnType<typeof buildTheater>['cinema']
