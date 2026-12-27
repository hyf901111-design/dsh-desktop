import * as T from 'three'
import { Kit, PI, sides } from './kit'
import { daylight } from './lighting'
import type { Surfaces } from './surfaces'
import { ivory, standbyScreen, theaterArt } from './theater-art'
import { aisleEdge, audience, bowl, presentationStand, stage } from './theater-hall'
import { foyer } from './theater-foyer'
import { theaterMarquee } from './theater-marquee'
import { envelope, glazing, plaza, soffit, windowView } from './theater-shell'
import { lectern, levelAt, pavilion, screen, stageX, theaterPlan, type CinemaSeat } from './theater-plan'

type View = { yaw: number; pitch?: number; height?: number; eye?: boolean }
type PavilionLights = {
  curtain: T.MeshBasicMaterial
  sky: T.MeshBasicMaterial
  outline: T.MeshBasicMaterial
  outside: ReturnType<typeof windowView>
}
function houseLights(scene: T.Scene, surfaces: Surfaces, { curtain, sky, outline, outside }: PavilionLights) {
  const spill = surfaces.halo.opacity
  const ambient = new T.HemisphereLight(0xfff7ea, 0xafa6a2, 1.27)
  const key = new T.DirectionalLight(0xfff5e7, 1.213)
  key.position.set(3, 23, 7)
  key.castShadow = true
  key.shadow.mapSize.setScalar(2048)
  Object.assign(key.shadow.camera, { left: -21, right: 21, top: 21, bottom: -21, near: 0.1, far: 57 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.00013
  key.shadow.normalBias = 0.019
  const reflection = new T.DirectionalLight(0xc9deff, 1.14)
  reflection.position.set(-2.34, 6, -9.2)
  scene.add(ambient, key, reflection)
  const background = new T.Color(), daylightTone = new T.Color(), glassTint = new T.Color()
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
  const foyerLights: T.PointLight[] = []
  for (const z of [6.72, -4.992]) {
    const light = new T.PointLight(0xffe9d0, 14.7, 7.96)
    light.position.set(8.413, z > 0 ? 5.441 : 3.861, z)
    foyerLights.push(light)
    scene.add(light)
  }
  const sunset = new T.Color(2.67, 1.17, 0.44)
  const nightGlass = new T.Color(0xffcb84)
  const glassTone = new T.Color()
  let ambientPower = 1, stripPower = 1,
    darkness = 0,
    inside = 0
  function light(date: Date, eye = 0, scheme?: 'dark' | 'light') {
    const k = daylight(date, scheme)
    daylightTone.copy(k.background)
    glassTint.setRGB(0.86, 1.11, 1.17).lerp(sunset, k.night)
    glassTone.setHex(0xa4c0d4).lerp(nightGlass, k.night)
    curtain.opacity = 0.825 - eye * 0.638
    outside.theme(k.night >= 0.5)
    ambientPower = 1 - k.night * 0.336
    inside = eye
    stripPower = 0.876 + k.night * 0.186
    return k.night >= 0.5
  }
  function update(off: boolean, dt: number, speaking: number) {
    darkness = T.MathUtils.damp(darkness, off ? 1 : 0, 4.6, Math.max(0,dt))
    // Dim physical fixtures, not the image. Keep a little reflected light
    // on the steps and the presenter. The projection has its own shader.
    const dim = darkness * (1 - 0.13 * speaking)
    outside.dim(darkness)
    background.copy(daylightTone).multiplyScalar(1 - darkness * 0.989)
    curtain.color.copy(glassTint).multiplyScalar(1 - darkness * 0.974)
    sky.color.copy(glassTone).multiplyScalar(1.18 - darkness * 1.15)
    surfaces.light.color.setScalar(stripPower * (1 - dim * 0.939))
    surfaces.halo.opacity = spill * (1 - 0.957 * darkness)
    outline.color.setScalar(stripPower * (1 - darkness * 0.987))
    const amount = ambientPower * (1 - 0.936 * dim)
    ambient.intensity = T.MathUtils.lerp(1.514, 1.129, inside) * amount
    key.intensity = T.MathUtils.lerp(1.804, 0.48, inside) * amount
    reflection.intensity = T.MathUtils.lerp(0.548 + inside * 0.196, 1.13, speaking) * (1 - 0.85 * dim)
    podium.intensity = 6.6 * (1 - 0.91 * dim)
    for (const light of wallLights) light.intensity = T.MathUtils.lerp(9.7, 11.39, inside) * (1 - dim * 0.991)
    for (const light of foyerLights) light.intensity = 14.7 * (1 - darkness * 0.982)
  }
  return { light, update, get darkness() { return darkness } }
}

export function buildTheater(shared: Surfaces) {
  // The other three cached rooms reuse the atlas. Dimming the theater must
  // never leave their task lamps or contact lights turned down.
  const surfaces: Surfaces = Object.assign(Object.create(shared), {
    light: shared.light.clone(), halo: shared.halo.clone(),
  })
  const scene = new T.Scene()
  scene.name = '方达剧院'
  const art = theaterArt()
  const layer = (name: string, draw: (k: Kit) => void) => {
    const group = Kit.build(name, surfaces, draw)
    scene.add(group)
    return group
  }
  layer('剧院环形基座与前庭', plaza)
  layer('观众席与阶梯灯', (k) => bowl(k, art))
  layer('弧形木背观众席', audience)
  const proscenium = layer('发布台与嵌入式银幕', (k) => stage(k.at(stageX, 0, 0)))
  layer('观众席侧边护栏', (k) => {
    for (const side of sides) aisleEdge(k.at(stageX, 0, 0), side)
  })
  const curtain = glazing()
  const outside = windowView()
  scene.add(outside.vista)
  const shell = layer('倾斜圆檐、玻璃门厅与木饰面', (k) => envelope(k, art, curtain))
  // Section the near wall only where it would obscure the seats. Each
  // material belongs to this layer, so the cut never clips people or film.
  const outline = surfaces.light.clone()
  const nearPlane = new T.Plane()
  const guard = new T.Plane(new T.Vector3(0, -1, 0), 0.76)
  for (const obj of shell.children) {
    if (!(obj instanceof T.Mesh)) continue
    const finish =
      obj.material === curtain ? curtain : obj.material === surfaces.light ? outline : obj.material.clone()
    finish.clippingPlanes = [nearPlane, guard]
    finish.clipIntersection = true
    obj.material = finish
    obj.castShadow = false
  }
  const sky = new T.MeshBasicMaterial({ vertexColors: true })
  const roof = layer('穹顶天窗与环形灯带', (k) => soffit(k, sky))
  roof.traverse((o) => (o.castShadow = false))
  layer('环廊、花槽座椅与接待处', (k) => foyer(k, art))
  const marquee = theaterMarquee()
  scene.add(marquee.mesh)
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
  const lights = houseLights(scene, surfaces, { curtain, sky, outline, outside })
  let showing = false
  // A viewer can override the automatic dimmer for this visit. A slide
  // change, seat change or a remote presentation must not undo their choice.
  let lightsOff: boolean | undefined
  const cinema = {
    get dark() { return lightsOff ?? showing },
    get darkness() { return lights.darkness },
    setLightsOff(value?: boolean) { lightsOff = value },
    marquee,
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
      surfaces.light.dispose()
      surfaces.halo.dispose()
      outside.dispose()
      standby.dispose()
      feature.geometry.dispose()
      feed.dispose()
    },
  }
  function cutaway({ eye = false, yaw, pitch = 0.693, height = 40 }: View) {
    proscenium.visible = eye || Math.cos(yaw) > -0.093
    const sx = Math.sin(yaw),
      sz = Math.cos(yaw)
    // Full glazed ring on the map and from the seats. At low elevation a
    // travelling section plane preserves the floor and opens a sightline.
    const low = 1 - T.MathUtils.smoothstep(pitch, 0.45, 0.667)
    const turn = T.MathUtils.smoothstep(1 - sz, 0.06, 0.59)
    const close = 1 - T.MathUtils.smoothstep(height, 21.2, 30)
    const clip = eye ? 0 : Math.max(low, turn, close)
    nearPlane.normal.set(-sx, 0, -sz)
    nearPlane.constant = pavilion.x * sx + pavilion.z * sz + T.MathUtils.lerp(18.7, 2.68, clip)
    outside.vista.visible = eye
    roof.visible = eye
    return Number(proscenium.visible) + ':' + Number(eye)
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
      lights.update(cinema.dark, Math.min(0.13, time - previous), speaking)
      previous = time
    },
  }
}
export type Cinema = ReturnType<typeof buildTheater>['cinema']
