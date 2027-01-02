import type { OfficeCamera } from './visit'
import * as T from 'three'
import plan from '../assets/venues/community.json'
import type { Venue } from './venue-switch'
import { air } from './air'
import { scenePixelRatio } from './desktop'
import { pavilion } from './theater-plan'

// Film curve, two-scale bloom and ordered colour quantisation adapted from the
// Troy / Cinderwatch renderer. Orthographic depth is linear, so the occlusion
// kernel works in camera space in metres even when zooming into a desk.
const vertexShader = `
varying vec2 vUv;
void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }
`
const extract = `
varying vec2 vUv;
uniform sampler2D source;
uniform vec2 pixel;
void main(){
  vec3 s=vec3(0.);
  for(int i=0;i<4;i++){
    vec2 sgn=vec2(float(i%2),float(i/2))*2.-1.;
    vec3 c=texture2D(source,vUv+pixel*sgn*.79).rgb;
    float bright=max(c.r,max(c.g,c.b));
    s+=c*smoothstep(.87,2.04,bright);
  }
  gl_FragColor=vec4(s*.25,1.);
}`
const blur = `
varying vec2 vUv;
uniform sampler2D source;
uniform vec2 delta;
void main(){
  vec3 c=texture2D(source,vUv).rgb*.227027;
  c+=(texture2D(source,vUv+delta*1.384615).rgb+texture2D(source,vUv-delta*1.384615).rgb)*.316216;
  c+=(texture2D(source,vUv+delta*3.230769).rgb+texture2D(source,vUv-delta*3.230769).rgb)*.070270;
  gl_FragColor=vec4(c,1.);
}`

const finalPass = `
varying vec2 vUv;
uniform sampler2D source, depth, glowA, glowB, park;
uniform float parkOpacity;
uniform vec2 resolution, viewport, groundCentre, groundRight, groundUp;
uniform float unit, rangeZ, focus, closeUp, lens;
uniform bool office;
uniform bool theater;
float bayer2(vec2 a){ a=floor(a); return fract(a.x*.5+a.y*a.y*.75); }
float bayer4(vec2 a){ return bayer2(.5*a)*.25+bayer2(a); }
float bayer8(vec2 a){ return bayer4(.5*a)*.25+bayer2(a); }
float hash12(vec2 p){ vec3 q=fract(p.xyx*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 filmic(vec3 x) { return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.); }
float zAt(vec2 p){
  float z=texture2D(depth,p/resolution).x;
  if (lens<.0001||z>=.99999994) return z*rangeZ;
  return z*rangeZ/(1.+(1.-z)*rangeZ/lens);
}

float occlusion(vec2 p,float z,float seed) {
  float stride=lens>0.?unit*(z+lens):unit;
  float l=z-zAt(p-vec2(1.,0.)), r=zAt(p+vec2(1.,0.))-z;
  float b=z-zAt(p-vec2(0.,1.)), t=zAt(p+vec2(0.,1.))-z;
  vec3 n=normalize(vec3(abs(l)<abs(r)?l:r, abs(b)<abs(t)?b:t, stride));
  float a=seed*6.283185, result=0.;
  for(int i=0;i<16;i++) {
    float f=(float(i)+.5)/16.;
    vec2 delta=round(vec2(cos(a),sin(a))*min(54.,.53/stride)*(.064+f*f));
    vec3 v=vec3(delta*stride,z-zAt(p+delta));
    float d=length(v);
    result+=max(dot(n,v)-.009,0.)/(d+.034)*(1.-smoothstep(.08,.69,d));
    a+=2.399963;
  }
  return max(.39,1.-result*.159);
}

void main(){
  // Nearest pixels with a subpixel-wide reconstruction edge, including on Retina.
  vec2 texel=vUv*resolution, scale=max(vec2(1.),viewport/resolution);
  vec2 f=fract(texel)-.5, edge=.5-.5/scale;
  vec2 pos=floor(texel)+.5;
  vec2 uv=(pos+(f-clamp(f,-edge,edge))*scale)/resolution;
  vec3 col=texture2D(source,uv).rgb;
  float z=zAt(pos);
  // Blend the neighbourhood only behind the cutaway. Leave its contact
  // shadow intact and fade the distant layer as the eye enters the room.
  // With orthographic projection the ground position is affine in screen UV.
  if (z>=rangeZ-.01){
    vec2 mid=groundCentre+groundRight*(vUv.x-.5)+groundUp*(vUv.y-.5);
    vec2 centre=office ? vec2(0.,3.45) : vec2(0.,2.28);
    vec2 extent=office ? vec2(12.,12.18) : vec2(10.9,10.88);
    float d=length(max(abs(mid-centre)-extent,vec2(0.)));
    if (theater) d=max(0.,length(mid-vec2(${pavilion.x},${pavilion.z}))-${pavilion.base});
    float strength=lens>0. ? smoothstep(38.,170.,lens) : 1.;
    float shade=1.-strength*(.32*exp(-5.5*d)+.27*exp(-1.36*d));
    vec2 q=(vUv-.5)*vec2(.85,1.);
    float soft=1.046+.104*q.y-.19*dot(q,q);
    vec3 paper=pow(max(vec3(0.),col*soft*shade),vec3(1./2.2));
    if (parkOpacity>0.) {
      vec2 k=vec2(.76)/vec2(textureSize(park,0));
      vec3 garden=(texture2D(park,vUv+k).rgb+texture2D(park,vUv-k).rgb+
                   texture2D(park,vUv+vec2(k.x,-k.y)).rgb+texture2D(park,vUv+vec2(-k.x,k.y)).rgb)*.25;
      garden=pow(garden*shade*soft,vec3(1./2.2));
      float edgeFade=1.-.59*smoothstep(.37,.64,length(q));
      // Soften truncated tree crowns and lamps at the camera-facing lip.
      if (theater) centre=vec2(${pavilion.x},${pavilion.z});
      float blend=parkOpacity;
      if (strength>0.) {
        float front=smoothstep(0.,5.,dot(centre-mid,normalize(groundUp)));
        float pitch=length(groundRight)*viewport.y/(length(groundUp)*viewport.x);
        float rim=mix(1.,smoothstep(.12,2.65,d*clamp(pitch,.32,1.)),front);
        blend*=edgeFade*rim;
      }
      // Through the glazing, the actual street replaces the distant matte.
      paper=mix(paper,garden,mix(theater ? 0. : .91,blend,strength));
    }
    gl_FragColor=vec4(paper+(hash12(gl_FragCoord.xy)-.5)*.006,1.);
    return;
  }
  float seed=bayer8(pos);
  if (z<rangeZ-.01) {
    float ao=occlusion(pos,z,seed);
    col*=mix(vec3(.86,.91,1.),vec3(1.),ao)*ao;
    // Subtle focus fall-off on a close shot, with depth rejection at the sill.
    float coc=closeUp*smoothstep(1.9,7.3,abs(z-focus));
    if(coc>.08){
      vec3 sum=col*2.;
      float count=2.;
      for(int i=0;i<12;i++){
        float angle=seed*3.14+float(i)*2.399963;
        vec2 offset=vec2(cos(angle),sin(angle))*sqrt(float(i)+1.)*coc*1.06;
        float weight=1.-smoothstep(1.7,4.6,abs(zAt(pos+offset)-z));
        sum+=texture2D(source,uv+offset/resolution).rgb*weight;
        count+=weight;
      }
      col=sum/count;
    }
  }
  vec3 bloom=texture2D(glowA,vUv).rgb*.18 + texture2D(glowB,vUv).rgb*.26;
  col+=bloom;
  vec2 q=(vUv-.5)*vec2(1.,.91);
  float vig=smoothstep(.22,.83,length(q));
  col=filmic(col*mix(.905,.742,vig));
  float y=dot(col,vec3(.2126,.7152,.0722));
  col=mix(vec3(y),col,.967);
  col+=vec3(.009,.014,.032)*(1.-smoothstep(.0,.31,y));
  col=pow(max(col,vec3(0.)),vec3(1./2.2));
  col=floor(col*53.+seed)/53.;
  col+=(hash12(gl_FragCoord.xy)-.5)*.014;
  gl_FragColor=vec4(col,1.);
}`

export function createRenderer(
  canvas: HTMLCanvasElement,
  sources: T.Vector3[],
  venue: Venue,
  context?: WebGL2RenderingContext | null,
) {
  const gl = new T.WebGLRenderer({
    canvas,
    context: context ?? undefined,
    alpha: false,
    antialias: false,
    stencil: false,
    powerPreference: 'high-performance',
  })
  gl.localClippingEnabled = true
  gl.shadowMap.enabled = true
  gl.shadowMap.type = T.PCFSoftShadowMap
  gl.shadowMap.autoUpdate = false
  gl.info.autoReset = false
  const hdr = gl.extensions.has('EXT_color_buffer_float')
  const target = (depth = false) => {
    const t = new T.WebGLRenderTarget(1, 1, {
      type: hdr ? T.HalfFloatType : T.UnsignedByteType,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      depthBuffer: depth,
      stencilBuffer: false,
      samples: depth && hdr ? 2 : 0,
    })
    if (depth) t.depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType)
    return t
  }
  const world = target(true),
    a = target(),
    b = target(),
    c = target(),
    d = target()
  const pixel = new T.Vector2(),
    resolution = new T.Vector2(),
    viewport = new T.Vector2()
  let ambient = air(viewport, world.depthTexture!, sources)
  const source = { value: world.texture }
  const uniforms = {
    source,
    office: { value: venue === 'office' },
    theater: { value: venue === 'theater' },
    groundCentre: { value: new T.Vector2() },
    groundRight: { value: new T.Vector2() },
    groundUp: { value: new T.Vector2() },
    depth: { value: world.depthTexture },
    glowA: { value: a.texture },
    glowB: { value: c.texture },
    park: { value: null as T.Texture | null },
    parkOpacity: { value: 0 },
    resolution: { value: resolution },
    viewport: { value: viewport },
    unit: { value: 0.01 },
    rangeZ: { value: 1 },
    focus: { value: 1 },
    closeUp: { value: 0 },
    lens: { value: 0 },
  }
  const shader = (fragmentShader: string, uniforms: Record<string, T.IUniform>) =>
    new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false })
  const bright = shader(extract, { source, pixel: { value: pixel } })
  const delta = new T.Vector2()
  const gaussian = shader(blur, { source: { value: a.texture }, delta: { value: delta } })
  const compose = shader(finalPass, uniforms)
  const screen = new T.Scene(),
    eye = new T.OrthographicCamera()
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), bright)
  quad.frustumCulled = false
  screen.add(quad)
  function draw(material: T.ShaderMaterial, dest: T.WebGLRenderTarget | null) {
    quad.material = material
    gl.setRenderTarget(dest)
    gl.render(screen, eye)
  }
  function soften(input: T.WebGLRenderTarget, temp: T.WebGLRenderTarget, dest: T.WebGLRenderTarget, k: number) {
    gaussian.uniforms.source.value = input.texture
    delta.set(k / temp.width, 0)
    draw(gaussian, temp)
    gaussian.uniforms.source.value = temp.texture
    delta.set(0, k / dest.height)
    draw(gaussian, dest)
  }
  const forward = new T.Vector3(),
    v = new T.Vector3()
  return {
    gl,
    async prepare(scene: T.Scene, camera: OfficeCamera) {
      const previous = gl.getRenderTarget()
      let ready
      try {
        gl.setRenderTarget(world)
        ready = gl.compileAsync(scene, camera)
      } finally {
        gl.setRenderTarget(previous)
      }
      await ready
    },
    changeFloor(sources: T.Vector3[], venue: Venue) {
      ambient.dispose()
      ambient = air(viewport, world.depthTexture!, sources)
      uniforms.office.value = venue === 'office'
      uniforms.theater.value = venue === 'theater'
    },
    resize(w: number, h: number) {
      const dpr = Math.min(scenePixelRatio(), 2, Math.sqrt(4200000 / (w * h)))
      viewport.set(Math.max(1, Math.floor(w * dpr)), Math.max(1, Math.floor(h * dpr)))
      if (canvas.width !== viewport.x || canvas.height !== viewport.y) gl.setSize(viewport.x, viewport.y, false)
      const ratio = Math.min(dpr, Math.max(0.83, dpr * 0.625), Math.sqrt(1160000 / (w * h)), 1640 / w)
      resolution.set(Math.max(8, Math.round(w * ratio)), Math.max(8, Math.round(h * ratio)))
      pixel.set(1 / resolution.x, 1 / resolution.y)
      world.setSize(resolution.x, resolution.y)
      for (const t of [a, b]) t.setSize(resolution.x >> 1, resolution.y >> 1)
      for (const t of [c, d]) t.setSize(resolution.x >> 2, resolution.y >> 2)
    },
    render(scene: T.Scene, camera: OfficeCamera, focus: number, closeUp: number, shadows: boolean,
      backdrop?: { texture: T.Texture; opacity: number }) {
      gl.info.reset()
      uniforms.park.value = backdrop?.texture ?? null
      uniforms.parkOpacity.value = backdrop?.opacity ?? 0
      gl.shadowMap.needsUpdate = shadows
      gl.setRenderTarget(world)
      gl.render(scene, camera)
      function project(x: number, y: number, out: T.Vector2) {
        v.set(x, y, 0).unproject(camera)
        forward.set(x, y, -1).unproject(camera).sub(v)
        const rise = uniforms.office.value ? plan.sites.office.rise : 0
        v.addScaledVector(forward, (-0.523 - rise - v.y) / forward.y)
        return out.set(v.x, v.z)
      }
      if (camera instanceof T.PerspectiveCamera) {
        uniforms.lens.value = camera.near
        uniforms.unit.value = 2 / (camera.projectionMatrix.elements[5] * resolution.y)
      } else {
        uniforms.lens.value = 0
        uniforms.unit.value = (camera.top - camera.bottom) / resolution.y
      }
      if (!uniforms.lens.value || camera.near > 38) {
        const origin = project(0, 0, uniforms.groundCentre.value)
        project(2, 0, uniforms.groundRight.value).sub(origin)
        project(0, 2, uniforms.groundUp.value).sub(origin)
      }
      uniforms.rangeZ.value = camera.far - camera.near
      uniforms.focus.value = focus - camera.near
      uniforms.closeUp.value = closeUp
      draw(bright, a)
      soften(a, b, a, 1.3)
      soften(a, d, c, 1.6)
      soften(c, d, c, 2.45)
    },
    present(camera: OfficeCamera, now: number, film?: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>) {
      // Both overlays sample the room depth directly. Compose into the
      // canvas once and keep its color intact while drawing them in order.
      draw(compose, null)
      const autoClear = gl.autoClear
      gl.autoClear = false
      try {
        ambient.show(gl, camera, now)
        if (film) {
          film.material.uniforms.depth.value = world.depthTexture
          film.material.uniforms.size.value = viewport
          gl.render(film, camera)
        }
      } finally {
        gl.autoClear = autoClear
      }
    },
    dispose() {
      for (const t of [world, a, b, c, d]) t.dispose()
      for (const m of [bright, gaussian, compose]) m.dispose()
      ambient.dispose()
      quad.geometry.dispose()
      gl.dispose()
    },
  }
}
