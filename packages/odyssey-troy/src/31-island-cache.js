// A restart rotates both flank districts. Cache only the three finished
// layouts. Towers, fire emitters, enemies and wave clocks are per battle.
const islandCache=new Map()
function prepareIsland(i){
 const layout=G.layout
 if(!islandCache.has(layout)){
  const current=soupRng
  const map={chapter:i,layout,group:new THREE.Group(),fires:[],rng:makeRng(300+VOYAGE[i].id)}
  try{
   soupRng=map.rng
   const build=createIsland(map)
   while(!build.next().done){}
   islandCache.set(layout,map)
  }finally{soupRng=current}
 }
 return islandCache.get(layout)
}
