// Bake only the district landmark. No membership or addresses are included.
// node packages/digital-efund/tools/render-hills.mjs [output-directory]
import { build } from 'esbuild'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const output = process.argv[2] || resolve(root, 'assets/venues')
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
)
const { outputFiles } = await build({
  stdin: {
    contents: `
      import * as T from 'three'
      import { districtLights } from './src/hills-park'
      import { Avenue, streetFinishes } from './src/hills-kit'
      import { garden, shell, palm, cypress, lantern, jacaranda } from './src/hills-villas'
      import { homeDesign, houseZ } from './src/home-design'
      import { random } from './src/kit'
      import plan from './assets/venues/community.json'

      window.render = night => {
        const avenue=new Avenue(night, streetFinishes())
        const r=random(9351)
        const {sin,cos,PI}=Math
        const place=avenue.at(0,0,0,plan.yaw)
        place.shade(0,-.14,0,45,34)
        place.shape('disc',0,-.22,.4,17,.34,11.26,0x759052)
        place.shape('disc',-1,.44,-3.54,13,1.28,9.74,0x567446)
        place.shape('disc',-1,1.066,-3.54,12.76,.07,9.62,0x82a259)
        place.shape('disc',-.4,-.02,5.67,11.44,.17,7.63,0x849959)
        const choices=[{style:0,roof:0xae553c,wall:0xffeed7},{style:5,roof:0x695948,wall:0xffe2bc},
          {style:4,roof:0x516064,wall:0xffe6cd}]
        for(const [i,[x,y,z,a]] of [[-8,.59,2,.57],[-.7,2.38,-5.7,.31],[7.01,.43,3.14,-.475]].entries()) {
          const k=place.at(x,y,z,a)
          const d={...homeDesign('hill-'+i,[9,3,15][i]),...choices[i],pool:i===2,porch:i===2?1:-1}
          k.shape('disc',0,-.577,0,8.77,1,7.25,0x709153)
          garden(k,d)
          shell(k.at(0,.14,houseZ),d)
        }
        for (let i=0;i<17;i++) {
          const a=i*.209-3.195
          const x=cos(a)*14.62,z=sin(a)*10.046
          const tree=place.at(x,.28,z)
          if(i%4===1) palm(tree,5+r()*3,a)
          else if(i%5===2) jacaranda(tree,4.84,true)
          else cypress(tree,3.88+r()*2.96)
        }
        for(let i=0;i<85;i++) {
          const a=i*PI*2/85
          const x=cos(a)*16.13, z=sin(a)*10.663
          if(z>7.5 && Math.abs(x)<3) continue
          place.orb(x,.28+r()*.31,z,.84+r()*.72,.94+r()*.33,1.268,
            [0x3c7549,0x548040,0x365d3a,0x649551][i%4])
        }
        place.box(0,.09,10,3.29,.19,8.42,0xb3aa8f)
        for(let i=0;i<9;i++) place.box(-.35,.16+.208*i,6.477-i*.578,2.85,.331,.659,0xe7d3b1)
        for(const s of [-1,1]) {
          lantern(place.at(s*1.881,.13,11.332),3.4,1.53)
          palm(place.at(s*2.645,.21,9.47),5.81+r(),s)
          for(let i=0;i<4;i++) place.orb(s*(2.19+i*.809),.464,11.743,.86,.66,.81,0x507745)
        }
        const scene=new T.Scene()
        const focus=new T.Vector3(0,1.37,0)
        const light=districtLights(night,42,focus)
        scene.add(avenue.finish(),light.root)
        const gl=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
        gl.setSize(1080,720,false)
        gl.setClearColor(0,0)
        gl.shadowMap.enabled=true
        gl.shadowMap.type=T.PCFShadowMap
        const camera=new T.OrthographicCamera(-19.5,19.5,13,-13,.1,160)
        camera.position.set(sin(plan.yaw)*cos(plan.pitch),sin(plan.pitch),cos(plan.yaw)*cos(plan.pitch))
        camera.position.multiplyScalar(70).add(focus)
        camera.lookAt(focus)
        gl.render(scene,camera)
        return gl.domElement.toDataURL('image/webp',.95).split(',')[1]
      }
    `,
    resolveDir: root,
  },
  write: false,
  bundle: true,
  format: 'iife',
  loader: { '.png': 'dataurl', '.svg': 'text', '.webp': 'dataurl' },
})
await mkdir(output, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ offline: true })
  page.on('pageerror', (error) => console.warn(error.message))
  await page.addScriptTag({ content: outputFiles[0].text })
  for (const theme of ['light', 'dark']) {
    const buffer = Buffer.from(await page.evaluate((night) => window.render(night), theme === 'dark'), 'base64')
    if (buffer.length < 1024) throw new Error('Empty community landmark')
    await writeFile(resolve(output, 'hills-' + theme + '.webp'), buffer)
    console.log(theme, Math.round(buffer.length / 1024) + ' KiB')
  }
} finally {
  await browser.close()
}
