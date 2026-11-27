// Bundled with the pinned upstream package by scripts/build-app-factory-three.mjs.
import * as THREE from 'three'
import {GLTFLoader as ThreeGLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

// GLTFLoader normally fetches embedded image blobs through ImageBitmapLoader.
// A sandboxed preview can decode its own images through <img> with connect-src 'none'.
class GLTFLoader extends ThreeGLTFLoader {
  constructor(manager) {
    super(manager)
    this.register(parser=>{
      parser.textureLoader=new THREE.TextureLoader(parser.options.manager)
        .setCrossOrigin(parser.options.crossOrigin).setRequestHeader(parser.options.requestHeader)
      // Handle optional additional, self-contained glTF buffers without a fetch(data:) request.
      const load=parser.fileLoader.load.bind(parser.fileLoader)
      parser.fileLoader.load=(url,onLoad,onProgress,onError)=>{
        if(!/^data:application\/(?:octet-stream|gltf-buffer);base64,/i.test(url))return load(url,onLoad,onProgress,onError)
        queueMicrotask(()=>{
          try{
            const raw=atob(url.slice(url.indexOf(',')+1)),bytes=new Uint8Array(raw.length)
            for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
            onLoad(bytes.buffer)
          }catch(error){onError?.(error)}
        })
      }
      return {name:'OdysseyEmbeddedResources'}
    })
  }
}
document.currentScript.odysseyLibrary(Object.freeze({THREE,GLTFLoader}))
