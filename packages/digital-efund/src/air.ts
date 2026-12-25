import type { OfficeCamera } from './visit'
import * as T from 'three'
import { random } from './kit'

// Depth-aware wisps above hot cups.
export function air(viewport: T.Vector2, depth: T.Texture, sources: T.Vector3[]) {
  const plate = new T.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false })
  const scene = new T.Scene()
  const background = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { picture: { value: plate.texture } },
      depthWrite: false,
      depthTest: false,
      vertexShader: `
      varying vec2 tex;
      void main() { tex=uv; gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader: `
      varying vec2 tex;
      uniform sampler2D picture;
      void main() { gl_FragColor=texture2D(picture,tex); }`,
    }),
  )
  background.frustumCulled = false
  scene.add(background)
  const positions: number[] = [],
    drift: number[] = []
  const r = random(391)
  for (const site of sources) {
    for (let j = 0; j < 3; j++) {
      const seed = r() * 32
      for (let i = 0; i < 19; i++) {
        positions.push(site.x, site.y, site.z)
        drift.push(i / 19, seed, 1)
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('drift', new T.Float32BufferAttribute(drift, 3))
  const uniforms = { t: { value: 0 }, scale: { value: 1 }, depth: { value: depth }, viewport: { value: viewport } }
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      attribute vec3 drift;
      uniform float t, scale;
      varying vec4 tint;
      void main() {
        float seed=drift.y;
        vec3 p=position;
        {
          float u=fract(drift.x+t*.39+seed);
          float phase=seed+t*2.36-u*5.2;
          p.y+=.37*u;
          p.x+=sin(phase)*(.019+.018*u)+.046*u*u;
          p.z+=cos(phase*.73)*.023;
          float a=smoothstep(.0,.12,u)*(1.-smoothstep(.2,1.,u));
          tint=vec4(1.,.93,.87,a*.086);
          gl_PointSize=clamp(scale*mix(.031,.069,u),1.5,31.);
        }
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      uniform sampler2D depth;
      uniform vec2 viewport;
      varying vec4 tint;
      void main(){
        if (gl_FragCoord.z>texture2D(depth,gl_FragCoord.xy/viewport).r+.00003) discard;
        float d=length(gl_PointCoord-.5);
        gl_FragColor=vec4(tint.rgb,tint.a*(1.-smoothstep(.03,.5,d)));
      }`,
  })
  const dust = new T.Points(geometry, material)
  dust.frustumCulled = false
  scene.add(dust)
  return {
    plate,
    show(gl: T.WebGLRenderer, cam: OfficeCamera, now: number) {
      uniforms.t.value = (now % 3600000) * 0.001
      uniforms.scale.value =
        cam instanceof T.PerspectiveCamera ? viewport.y * 0.15 : viewport.y / (cam.top - cam.bottom)
      gl.setRenderTarget(null)
      gl.render(scene, cam)
    },
    dispose() {
      plate.dispose()
      background.geometry.dispose()
      background.material.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
