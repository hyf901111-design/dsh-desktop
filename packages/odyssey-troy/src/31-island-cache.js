// Only the campaign maps are retained. Generate the exact same meshes
// in short slices, without advancing the live battle's geometry RNG.
const islandCache=new Map()
let preferredIsland
function prepareIsland(i,deadline=Infinity){
 let job=islandCache.get(i)
 if(!job){
  const map={chapter:i,group:new THREE.Group(),fires:[],rng:makeRng(300+VOYAGE[i].id)}
  job={map,build:createIsland(map)}
  islandCache.set(i,job)
 }
 if(job.build){
  const current=soupRng
  try{
   soupRng=job.map.rng
   do{
    if(job.build.next().done){job.build=null;break}
   }while(performance.now()<deadline)
  }finally{soupRng=current}
 }
 if(!job.build)return job.map
}

function preloadIslands(){
 const pending=i=>i!==1&&(!islandCache.has(i)||islandCache.get(i).build!==null)
 function step(idle){
  const i=preferredIsland!=null&&pending(preferredIsland)?preferredIsland:VOYAGE.findIndex((_,j)=>pending(j))
  if(i<0)return
  const budget=Math.min(G.modal?4:2,idle?idle.timeRemaining():2)
  if(budget>=1||idle?.didTimeout)prepareIsland(i,performance.now()+budget)
  schedule()
 }
 function schedule(){
  if(window.requestIdleCallback)requestIdleCallback(step,{timeout:100})
  else setTimeout(step,16)
 }
 schedule()
}
