import * as T from 'three'
import { Kit, PI, sides } from './kit'
import { daylight } from './lighting'
import type { Surfaces } from './surfaces'
import { ivory, standbyScreen, theaterArt } from './theater-art'
import { aisleEdge, audience, bowl, ceiling, presentationStand, sideWall, stage } from './theater-hall'
import { foyer } from './theater-foyer'
import { lectern, levelAt, screen, stageX, theaterPlan, type CinemaSeat } from './theater-plan'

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
  const podium = new T.PointLight(0xffe6ce, 6.6, 4.5)
  podium.position.set(lectern.x + 0.62, lectern.y + 2.88, lectern.z + 0.72)
  scene.add(podium)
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
    inside = 0
  function light(date: Date, eye = 0, scheme?: 'dark' | 'light') {
    const k = daylight(date, scheme)
    background.copy(k.background)
    ambientPower = 1 - k.night * 0.336
    inside = eye
    surfaces.light.color.setScalar(0.876 + k.night * 0.186)
    return k.night >= 0.5
  }
  function update(showing: boolean, dt: number, speaking: number) {
    darkness = T.MathUtils.damp(darkness, showing ? 1 : 0, 3.8, dt)
    // Keep the audience readable from behind the lectern. Use the existing
    // stage fill so watching from a seat retains the darker projection look.
    const dim = darkness * (1 - 0.48 * speaking)
    const amount = ambientPower * (1 - 0.715 * dim)
    ambient.intensity = T.MathUtils.lerp(1.514, 1.129, inside) * amount
    key.intensity = T.MathUtils.lerp(1.804, 0.48, inside) * amount
    reflection.intensity = T.MathUtils.lerp(0.548 + darkness * 0.129 + inside * 0.196, 1.13, speaking)
    for (const light of wallLights) light.intensity = T.MathUtils.lerp(9.7, 11.39, inside) * (1 - dim * 0.873)
  }
  return { light, update }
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
  const lobby = layer('通廊、花槽座椅与接待处', (k) => foyer(k, art))
  const stand = layer('演讲台', (k) => presentationStand(k))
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
  const lights = houseLights(scene, surfaces)
  let showing = false
  const cinema = {
    standby: standby.image as HTMLCanvasElement,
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
    lobby.visible = !eye
    return [proscenium, ...walls.map((w) => w.low), roof].map((g) => Number(g.visible)).join('')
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
    update(time: number, speaking = 0) {
      // Lower the desk from the audience side to keep the speaker visible.
      // Restore the real glass plane continuously as the camera moves in.
      stand.scale.y = T.MathUtils.lerp(0.75, 1, speaking)
      stand.position.y = lectern.y * (1 - stand.scale.y)
      lights.update(showing, Math.min(0.13, time - previous), speaking)
      previous = time
    },
  }
}
export type Cinema = ReturnType<typeof buildTheater>['cinema']
