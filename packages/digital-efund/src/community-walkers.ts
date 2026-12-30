import * as T from 'three'
import { memberName, look, seedOf, type Identity } from './identity'
import { Worker, ramp } from './life'
import { Track } from './routes'
import { Steps, shortAngle } from './stride'
import { animate } from './motion'
import { sculpt } from './sculpt'
import type { Surfaces } from './surfaces'
import { depth, place, plan, project, laneSamples, walkingLanes } from './community'
import heightURL from '../assets/venues/park-heights.png'
import { desktop } from './desktop'
import type { Venue } from './venue-switch'

const { paths } = plan
type Street = keyof typeof paths
const streets: Street[] = ['west','east','south','north']
const trails: Street[] = ['bank','bend','porch','grove']
const limit = 6
const tile = 88
const span = 3.25
const size = 1.31
const eye = 0.91

function shuffle<T>(items: T[]) {
  const choices = items.slice()
  for (let i = choices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[choices[i], choices[j]] = [choices[j], choices[i]]
  }
  return choices
}

// Streets share the baked centre lines. Use the same planted footsteps and
// joint solver as the rooms, without ever moving a seated worker or a camera.
function stroll(path: Street, id: string, index: number) {
  const actor = new Worker(index, seedOf(id))
  const curve = new T.CatmullRomCurve3(paths[path].map(([x, z]) => new T.Vector3(x / size, 0, z / size)))
  const [start, end] = walkingLanes[path]
  const points = curve.getSpacedPoints(laneSamples).slice(start, end + 1)
  if (Math.random() < 0.5) points.reverse()
  const route = () => new Steps(new Track(points.slice()), actor.energy, actor.handedness)
  let steps = route()
  let elapsed = 0,
    progress = steps.track.length * (0.18 + Math.random() * 0.61)
  let wait = 0,
    direction = 0,
    face = steps.facing(progress)
  let speed = 0.82 + actor.energy * 0.16
  return (dt: number, inspecting: boolean, still: boolean) => {
    elapsed += dt
    if (!still && !inspecting) {
      if (wait > 0) {
        wait = Math.max(0, wait - dt)
        face = direction + Math.PI * ramp(0, 0.93, 1.12 - wait)
        if (wait === 0) {
          points.reverse()
          steps = route()
          progress = 0
        }
      } else {
        const remaining = steps.track.length - progress
        const pace = 0.81 + actor.energy * 0.21
        speed = Math.min(pace, speed + dt * 1.42, Math.sqrt(2.6 * remaining))
        progress += Math.min(remaining, dt * speed)
        face = steps.facing(progress)
        if (steps.track.length - progress < 0.005) {
          speed = 0
          direction = face
          wait = 1.9 + Math.random() * 3.5
        }
      }
    }
    const position = steps.track.at(progress)
    const standing = still || inspecting || wait > 0
    const yaw = inspecting && !still ? plan.yaw : face
    const turn = shortAngle(yaw - actor.pose.yaw)
    actor.pose = {
      ...position,
      seat: 0,
      chair: 0,
      step: 0,
      effort: 0,
      place: actor.desk,
      progress,
      yaw: elapsed > dt ? actor.pose.yaw + turn * (1 - Math.exp(-9 * dt)) : yaw,
      walk: standing ? 0 : Math.min(1, speed / 0.75),
      stride: standing ? undefined : steps,
    }
    return { actor, elapsed, screen: project(position.x * size, position.z * size, 0.165 + eye * size) }
  }
}

export function streetLife(
  map: HTMLElement,
  near: HTMLElement,
  gl: T.WebGLRenderer,
  surfaces: Surfaces,
  reduced: MediaQueryList,
  signal: AbortSignal,
  clearHover: () => void,
) {
  const scene = new T.Scene()
  const ambient = new T.HemisphereLight(0xfff6de, 0xdae2eb, 1.86)
  const sun = new T.DirectionalLight(0xffefd4, 1.98)
  sun.position.set(2, 7, 4)
  scene.add(ambient, sun)
  const coating = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.91 })
  // The atlas is shot from the map's fixed angle. Compare each animated
  // vertex against that same ray, not the bounding box of a whole tree.
  // This also clips feet and contact shadows behind benches and trunks.
  const anchors = Array.from({length:limit}, () => new T.Vector2())
  // Only pedestrians sample this atlas, and both shaders read exactly one
  // channel. Returning straight to a desk should never decode the park.
  const heights = new T.Texture()
  heights.format = T.RedFormat
  heights.generateMipmaps = false
  heights.minFilter = heights.magFilter = T.NearestFilter
  let terrain: HTMLImageElement | undefined
  const shadow = new T.MeshBasicMaterial({ color:0x162217, transparent:true, depthWrite:false })
  const patch = document.createElement('canvas')
  patch.width = patch.height = 48
  const pen = patch.getContext('2d')!
  const shade = pen.createRadialGradient(24,24,0,24,24,24)
  shade.addColorStop(0,'#000a')
  shade.addColorStop(1,'#0000')
  pen.fillStyle = shade
  pen.fillRect(0,0,48,48)
  shadow.map = new T.CanvasTexture(patch)
  const contact = new T.PlaneGeometry(1.29, 0.85)
  for (const mat of [coating, shadow]) mat.onBeforeCompile = shader => {
    shader.uniforms.parkHeight = {value:heights}
    shader.uniforms.foot = {value:anchors}
    shader.vertexShader = `uniform vec2 foot[${limit}]; varying vec3 street;
    ` + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec3 loc = (modelMatrix * vec4(transformed,1.)).xyz;
      int slot = int(clamp(floor(loc.x / ${span}),0.,${limit-1}.));
      loc.x -= (float(slot)+.5) * ${span};
      loc *= ${size};
      vec2 pos = foot[slot] + vec2(loc.x, loc.z*${Math.sin(plan.pitch)} - loc.y*${Math.cos(plan.pitch)});
      street = vec3(.5 + pos.x / ${plan.foreground.width}., .5 - pos.y / ${plan.foreground.height}., loc.y);`)
    shader.fragmentShader = `uniform sampler2D parkHeight; varying vec3 street;
    ` + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      float obstruction=texture2D(parkHeight,street.xy).r*2.55;
      if(obstruction>.085 && obstruction>street.z+.055) discard;`)
  }
  const camera = new T.OrthographicCamera(0, span * limit, span / 2, -span / 2, 0.1, 60)
  camera.position.set(0, eye + 14 * Math.sin(plan.pitch), 14 * Math.cos(plan.pitch))
  camera.lookAt(0, eye, 0)
  // A small strip in the existing renderer is enough for all six figures.
  // No additional WebGL context and no full-size animated map texture.
  const target = new T.WebGLRenderTarget(tile * limit, tile, { samples: 2 })
  target.texture.colorSpace = T.SRGBColorSpace
  const pixels = new ImageData(tile * limit, tile)
  const buffer = new Uint8Array(pixels.data.buffer)
  const clear = new T.Color()
  function create(person: Identity, members: Identity[], path: Street, index: number, walk = stroll(path,person.id,index)) {
    const style = look(person)
    const rig = sculpt(style, surfaces, coating)
    const stage = new T.Group()
    stage.position.x = span * (index + 0.5)
    stage.rotation.y = -plan.yaw
    const shade = new T.Mesh(contact,shadow)
    shade.rotation.x = -Math.PI/2
    stage.add(shade)
    stage.add(rig.mesh)
    scene.add(stage)
    const node = document.createElement('div')
    node.className = 'community-walker'
    node.dataset.walker = memberName(person, members)
    node.style.width = (span * size * 100) / plan.width + '%'
    node.hidden = true
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = tile
    if (desktop?.openPeer && !person.mine) {
      node.dataset.peer = person.id
      node.tabIndex = 0
      node.setAttribute('role', 'button')
      node.setAttribute('aria-label', '和' + node.dataset.walker + '聊天')
      canvas.setAttribute('aria-hidden', 'true')
    } else {
      canvas.setAttribute('role', 'img')
      canvas.setAttribute('aria-label', node.dataset.walker)
    }
    node.append(canvas)
    map.insertBefore(node, near)
    const ctx = canvas.getContext('2d')!
    return {
      id: person.id,
      path, walk,
      update(dt: number) {
        const { actor, elapsed, screen } = walk(dt, node.hasAttribute('data-lit'), reduced.matches)
        animate(rig, style, actor, elapsed)
        rig.mesh.position.set(0, 0, 0)
        anchors[index].set(screen.x,screen.y + Math.cos(plan.pitch) * eye * size)
      },
      paint() {
        const {x,y} = anchors[index]
        place(node, x, y - Math.cos(plan.pitch) * eye * size)
        // Only sort actors relative to each other. The shared height atlas
        // already masks every visible wall, branch, lamp and bench, so even
        // the front edge of a wall must not cover a nearer person twice.
        node.style.zIndex = String(8004 + depth(y))
        ctx.putImageData(pixels, -index * tile, 0, index * tile, 0, tile, tile)
        // A hidden figure must not grab clicks or stop behind a tree on hover.
        let visible = 0
        for(let j=21;j<71;j+=4) for(let i=28;i<60;i+=4)
          if (buffer[4*((j*limit+index)*tile+i)+3]>170) visible++
        node.toggleAttribute('data-obscured', visible<9)
        node.hidden = false
      },
      dispose() {
        if (node.hasAttribute('data-lit')) clearHover()
        node.remove()
        scene.remove(stage)
        rig.mesh.skeleton.dispose()
        rig.mesh.geometry.dispose()
      },
    }
  }
  type Visitor = ReturnType<typeof create>
  let figures: Visitor[] = []
  let current: Identity[] | undefined, peers: Identity[] | undefined, venue: Venue | undefined
  let version = '',
    generation = 0,
    frame = 0,
    last = 0,
    drawing = false
  let paused = false
  let routes: Street[] = []
  function schedule() {
    if (paused || !venue || signal.aborted || frame || document.hidden || !figures.length) return
    if (!terrain) {
      const image = terrain = new Image()
      image.onload = () => {
        if (terrain !== image) return
        heights.image = image
        heights.needsUpdate = true
        schedule()
      }
      image.src = heightURL
    }
    if (heights.image) frame = requestAnimationFrame(render)
  }
  function releaseAtlas() {
    if (terrain) {
      terrain.onload = null
      terrain.removeAttribute('src')
      terrain = undefined
    }
    heights.dispose()
    heights.image = null
    target.dispose()
  }
  async function render(now: number) {
    frame = 0
    if (paused || !venue || document.hidden || !figures.length || signal.aborted) return
    if (drawing || gl.getContext().isContextLost() || (last && now - last < 40)) return schedule()
    const dt = last ? Math.min((now - last) / 1000, 0.12) : 0
    last = now
    const batch = figures
    for (const actor of batch) actor.update(dt)
    const previous = gl.getRenderTarget()
    const alpha = gl.getClearAlpha()
    gl.getClearColor(clear)
    let read: Promise<unknown>
    try {
      gl.setRenderTarget(target)
      gl.setClearColor(0, 0)
      gl.render(scene, camera)
      read = gl.readRenderTargetPixelsAsync(target, 0, 0, tile * limit, tile, buffer)
    } finally {
      gl.setRenderTarget(previous)
      gl.setClearColor(clear, alpha)
    }
    drawing = true
    try {
      await read
      if (batch === figures) for (const actor of batch) actor.paint()
    } catch (error) {
      if (!signal.aborted && !gl.getContext().isContextLost()) console.warn('社区人物暂时无法绘制', error)
    } finally {
      drawing = false
      if (!venue || paused) releaseAtlas()
    }
    if (!reduced.matches || batch !== figures) schedule()
  }
  function clearFigures() {
    cancelAnimationFrame(frame)
    frame = last = 0
    for (const visitor of figures) visitor.dispose()
    figures = []
    version = ''
  }
  function populate() {
    if (!venue || !current) return
    const roster = !desktop ? current : [...(peers ?? []), ...current.filter((a) => a.mine)]
    const unique = new Map(roster.filter((p) => p.id && p.owner && p.name && p.character).map((p) => [p.id, p]))
    // Keep positions stable across polling and message updates. Never fill
    // empty slots with the anonymous offline rehearsal cast.
    const keep = figures.flatMap((p) => (unique.has(p.id) ? [unique.get(p.id)!] : []))
    const chosen = keep.concat(shuffle([...unique.values()].filter((p) => !keep.includes(p)))).slice(0, limit)
    const stamp = JSON.stringify(
      chosen.map(({ id, owner, name, character, appearance, mine }) => [id, owner, name, character, appearance, mine]),
    )
    if (stamp === version) return
    const continuing = new Map(figures.filter(p=>unique.has(p.id)).map(p=>[p.id,p]))
    const free = routes.filter(path=>!figures.some(p=>p.path===path && continuing.has(p.id)))
    clearFigures()
    version = stamp
    figures = chosen.map((p,i) => {
      const previous = continuing.get(p.id)
      return create(p,chosen,previous?.path ?? free.shift()!,i,previous?.walk)
    })
    schedule()
  }
  let refreshTimer: number | undefined
  function forgetPeers() {
    generation++
    window.clearTimeout(refreshTimer)
    peers = undefined
    clearFigures()
  }
  function hide() {
    venue = undefined
    forgetPeers()
    if (!drawing) releaseAtlas()
  }
  function show(next: Venue) {
    hide()
    venue = next
    routes = shuffle(streets).concat(shuffle(trails))
    populate()
    loadPeers()
  }
  async function loadPeers(refresh = false) {
    if (!venue || !current || !desktop || document.hidden || signal.aborted || (peers && !refresh)) return
    const revision = generation
    peers ??= []
    let visitors: Identity[] = []
    try {
      const { status, body } = await desktop.request({ action: 'community', fromVenue: venue })
      if (status === 200 && Array.isArray(body.visitors)) visitors = body.visitors
    } catch {
      // Never keep a previous permission snapshot if membership cannot be verified.
    }
    if (revision !== generation || signal.aborted) return
    peers = visitors
    populate()
    refreshTimer = window.setTimeout(() => void loadPeers(true), 30_000)
  }
  document.addEventListener('visibilitychange', () => {
    if (desktop && document.hidden) forgetPeers()
    else {
      void loadPeers()
      schedule()
    }
  }, { signal })
  reduced.addEventListener(
    'change',
    () => {
      last = 0
      schedule()
    },
    { signal },
  )
  signal.addEventListener(
    'abort',
    () => {
      hide()
      coating.dispose()
      shadow.map?.dispose()
      shadow.dispose()
      contact.dispose()
    },
    { once: true },
  )
  return {
    show,
    hide,
    pause(value: boolean) {
      paused = value
      last = 0
      if (!paused) return schedule()
      cancelAnimationFrame(frame)
      frame = 0
      if (!drawing) releaseAtlas()
    },
    members(people?: Identity[]) {
      current = people
      if (!current) {
        forgetPeers()
      } else {
        populate()
        loadPeers()
      }
    },
    theme(dark: boolean) {
      ambient.color.set(dark ? 0xc6dcff : 0xfff6de)
      ambient.intensity = dark ? 1.17 : 1.86
      sun.intensity = dark ? 1.67 : 1.98
      last = 0
      schedule()
    },
  }
}
