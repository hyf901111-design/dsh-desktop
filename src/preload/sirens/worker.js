import {compose} from './chant.js'
const factory={createBuffer(_,n){
 const channels=[new Float32Array(n),new Float32Array(n)]
 return {getChannelData:i=>channels[i]}
}}
self.onmessage=({data:{id,params}})=>{
 const pcm=compose(factory,...params)
 const left=pcm.getChannelData(0),right=pcm.getChannelData(1)
 self.postMessage({id,left,right},[left.buffer,right.buffer])
}
