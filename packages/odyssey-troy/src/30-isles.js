// One breach leads to three city streets. Coordinates (u,v) run along the
// wall and into town. The two shared stretches are built and paved once.
function court(u,v){return [(u+v)*Math.SQRT1_2,(v-u)*Math.SQRT1_2]}
const flanks=[
 {name:'市集',path:[[4.4,.34],[10.8,.55],[13.65,1.29],[14.35,3.2],[14,5.39],[11.08,7.2],[10.3,9.43],[10.56,13.66],[9.14,15.5],[4.97,16.19]],
  pads:[[17.28,3.35],[8.22,3.8],[13.32,9.9],[7.31,10.3],[10.05,18.33]]},
 {name:'月桂园',path:[[4.3,.33],[9.6,.6],[11.3,2],[11.49,5.29],[14.8,8.72],[14.53,10.93],[11.68,12.8],[8.04,13.32],[6.76,16.2],[4.6,17.7]],
  pads:[[14.69,2.88],[8.42,4.47],[17.63,10.48],[9.32,10.16],[10.7,16.75]]},
 {name:'商埠',path:[[4.34,.54],[8.62,.55],[10.39,1.94],[10.51,4.66],[12.31,6.05],[15.29,7.05],[15.82,8.75],[15.35,13.4],[13.49,15.36],[9.52,15.43],[5,17.57]],
  pads:[[13.58,3.17],[7.6,4.08],[12.82,9.37],[9.5,12.53],[11.48,18.44]]}
]
const stronghold={horse:[-3.95,2.41,.97],wall:[[-3.64,24.13],[3.64,24.13]],gate:[0,-4.93],target:[0,24.39]}
const entryWay=[[0,-8.06],stronghold.gate,[0,.32]]
const centerStreet=[[-.14,3.13],[-3.79,5.71],[-4.4,8.6],[-2.63,9.78],[1.31,10.24],[3.83,11.7],[3.74,14.27],[1.48,15.88]]
const keepWay=[[0,17.86],[.22,19.12],[.88,21.24],[.1,22.24],[0,23.92]]
const keepPads=[[-4.56,3.05],[3.53,3.89],[-.4,7.01],[-3.18,12.99],[4.12,20.8],[-4.26,20.49]]
const siteCount=flanks[0].pads.length*2+keepPads.length
function defensePlan(index){
 const west=flanks[index],east=flanks[(index+1)%flanks.length]
 const reflect=points=>points.map(([u,v])=>[-u,v])
 const plaza=index===1?reflect(centerStreet):centerStreet
 const middle=keepPads.map(([u,v],j)=>[j<4&&index===1?-u:u,v])
 return {...stronghold,west,east,entry:entryWay,paths:[east.path,plaza,reflect(west.path)],tail:keepWay,
  pads:[...east.pads,...middle.slice(0,5),...reflect(west.pads),middle[5]]}
}
function roadCurve(path){
 const curve=new THREE.CatmullRomCurve3(path.map(([u,v])=>{const [x,z]=court(u,v);return new V(x,0,z)}))
 const L=curve.getLength(), count=Math.ceil(L*5), pieces=curve.getSpacedPoints(count)
 const pos=(s,side=0)=>{
  const q=clamp(s/L,0,.999999)*count, n=Math.floor(q), a=pieces[n],b=pieces[n+1],dir=Math.atan2(b.x-a.x,b.z-a.z)
  return {x:lerp(a.x,b.x,q-n)+Math.cos(dir)*side,z:lerp(a.z,b.z,q-n)-Math.sin(dir)*side,dir}
 }
 function near(x,z) {
  let d=Infinity, s=0
  for(let j=0;j<=count;j+=2){const p=pieces[j],v=dist2(x,z,p.x,p.z);if(v<d){d=v;s=j*L/count}}
  return {d:Math.sqrt(d),s}
 }
 return {L,pos,near}
}
function makeRoute(i,map){
 const {entry,paths,tail,pads}=map.district=defensePlan(map.layout??0)
 const first=roadCurve(entry),last=roadCurve(tail)
 const branches=paths.map(p=>roadCurve([entry.at(-1),...p,tail[0]]))
 map.roads=[first,...branches,last]
 map.routes=branches.map((branch,lane)=>{
  const fork=first.L,join=fork+branch.L
  return {
   lane,fork,join,L:join+last.L,
   pos(s,side=0){
    if(s<fork)return first.pos(s,side)
    if(s>=join)return last.pos(s-join,side)
    const p=branch.pos(s-fork,side),d=Math.min(s-fork,join-s)
    // Offset files fan out after the arch and merge again at the inner square.
    if(d<1.72){
     const dir=s-fork<join-s?first.pos(fork).dir:last.pos(0).dir
     const f=smooth(0,1.72,d)
     if(side){
      const q=branch.pos(s-fork)
      p.x=lerp(q.x+Math.cos(dir)*side,p.x,f)
      p.z=lerp(q.z-Math.sin(dir)*side,p.z,f)
     }
     p.dir=dir+angDiff(dir,p.dir)*f
    }
    return p
   },
   near(x,z){
    const a=first.near(x,z),b=branch.near(x,z),c=last.near(x,z)
    if(a.d<=b.d&&a.d<=c.d)return a
    return b.d<=c.d?{s:fork+b.s,d:b.d}:{s:join+c.s,d:c.d}
   }
  }
 })
 map.pads=pads.map(([u,v],id)=>{
  const [x,z]=court(u,v)
  let best
  for(const route of map.routes){
   const p=route.near(x,z)
   if(!best||p.d<best.d)best={...p,route,lane:route.lane}
  }
  return {id,x,z,...best}
 })
}
function* decorateRoad(s,r,c,map){
 // Continuous stone strips at the shared gate, with smaller paving blocks in
 // the side streets. Adjoining blocks follow the same cross-section on bends.
 const sand=C(0xbf9874)
 for(const road of map.roads){
  const {L,pos}=road,main=road===map.roads[0],w=main?1.426:.97
  const tile=(d,side,y)=>{const p=pos(d,side);return [p.x,y,p.z]}
  for(let d=0;d<L;d+=.36)
   s.quad(tile(d,-w,0.044),tile(d+.36,-w,.044),tile(d+.36,w,.044),tile(d,w,.044),mulC(sand,.7),L_COBBLE,.92)
  const files=main?7:5
  for(let k=0;k<files;k++){
   yield
   let d=0
   while(d<L){
    const step=Math.min(L-d,(!d&&k%2)?.29:r.range(.52,.86))
    const x=w*(k*2/files-1)+.004,z=w*((k+1)*2/files-1)-.004
    const a=d+.002,b=d+step-.002
    if(a<b){
     const y=.085+r.range(-.003,.004)
     s.quad(tile(a,x,y),tile(b,x,y),tile(b,z,y),tile(a,z,y),mulC(sand,r.range(.82,1.14)),L_COBBLE,.82,{emis:.026})
    }
    d+=step
   }
  }
  for(let d=.14;d<L;d+=.64)for(const side of [-1,1]){
   const p=pos(d,side*(w+.036))
   s.box(.133,.091,.622,p.x,.063,p.z,mulC(stone,.94),{r:[0,p.dir,0],l:L_ROCK,emis:.049})
  }
  yield
 }
 // The processional road fans out on the sun mosaic, then reconvenes
 // below the citadel. Neither square is a fourth spawn point.
 for(const [point,width] of [[map.district.entry.at(-1),2.43],[map.district.tail[0],2.07]]){
  const [px,pz]=court(...point)
  s.cyl(width,.102,px,.068,pz,C(0xc69262),{l:L_COBBLE,n:32})
  s.cyl(width-.18,.077,px,.089,pz,C(0xac815b),{l:L_COBBLE,n:32})
  s.cyl(.43,.018,px,.13,pz,brass,{...metal,n:16})
  for(let i=0;i<16;i++){
   const a=i*TAU/16
   const rim=width-.17
   s.box(rim*.379,.037,.121,px+rim*Math.sin(a),.12,pz+rim*Math.cos(a),i%2?bronze:bone,{r:[0,a,0]})
   const vertex=(off,rad)=>[px+rad*Math.sin(a+off),.135,pz+rad*Math.cos(a+off)]
   s.tri(vertex(-.17,.5),vertex(0,width*(i%2?.68:.48)),vertex(.17,.5),i%2?bone:brass,L_MASON,.86)
  }
 }
 const bases=new Soup()
 for(const p of map.pads) {
  const {x,z}=p
  bases.cyl(1.31,.16,x,.058,z,basalt,{n:12,l:L_MASON})
  bases.cyl(1.16,.16,x,.159,z,bone,{n:12,l:L_MASON,emis:.047})
  bases.cyl(.94,.025,x,.244,z,C(0xb09672),{n:12,l:L_COBBLE,emis:.02})
  for(let j=0;j<12;j++){
   const a=TAU*j/12
   bases.box(.51,.12,.22,x+Math.sin(a)*1.1,.211,z+Math.cos(a)*1.1,mulC(stone,r.range(.72,1.08)),{r:[0,a,0],l:L_ROCK,emis:.051})
  }
  for(const a of [PI/4,-PI/4])bases.box(.158,.038,1.21,x,.27,z,dark,{r:[0,a,0]})
 }
 // Reveal construction sites with the towers once the gate sequence ends.
 map.bases=solid(bases)
 map.group.add(map.bases)
}
// A hillside to the west, a working waterfront to the east. Beyond
// the defences the same street grid continues down to the water.
function portEdge(v){
 return v<0?22.6-.38*v:v<=8?22.6-.26*v:v<=16?20.52:v<=25?20.52-.54*(v-16):15.66+.25*(v-25)
}
function* waterfront(s,r,c){
 const bank=new Soup(),town=C(0x95836e),camp=C(0x675140)
 for(let v=-32;v<49;v++){
  if(v%5===0)yield
  const a=portEdge(v),b=portEdge(v+1)
  for(let u=-52;u<Math.max(a,b);u++){
   const col=mulC(v>=-5?town:camp,r.range(.82,1.13))
   const y=v>=-5?0:-.011
   bank.quad([Math.min(a,u),y,v],[Math.min(b,u),y,v+1],[Math.min(b,u+1),y,v+1],[Math.min(a,u+1),y,v],col,v>=-5?L_COBBLE:L_DIRT,.95,{uvs:.43})
  }
  bank.quad([a,0,v],[b,0,v+1],[b,-2.83,v+1],[a,-2.83,v],basalt,L_MASON,.93)
  const angle=Math.atan2(b-a,1),len=Math.hypot(1,b-a)
  bank.box(.59,.26,len-.018,(a+b)*.5-.19,.015,v+.5,stone,{r:[0,angle,0],l:L_MASON})
  if(v%3===0){
   bank.box(.41,.61,.42,a-.23,.31,v,basalt,masonry)
   bank.cyl(.26,.11,a-.23,.65,v,bronze,{n:8})
  }
  for(let i=0;i<2;i++)bank.rock(r.range(.42,.88),a+.18,-2.1,v+i*.4,mulC(basalt,r.range(.62,1.06)),{d:0})
 }
 s.merge(bank,{ry:PI/4})
}
function seaFloor() {
 const water=new Soup(), col=WHITE
 for(let i=-40;i<43;i++)for(let j=-40;j<43;j++){
  const x=i*2,z=j*2
  const v=(u,w)=>[u,-2.29,w],o={sway:.95,uvs:.36}
  water.quad(v(x,z),v(x,z+2),v(x+2,z+2),v(x+2,z),col,L_PLAIN,.22,o)
 }
 SH.uSky.value.setRGB(.008,.019,.041)
 SH.uWat.value.set(0,.88,1.4,0)
 return solid(water,MAT.water,false)
}
function* createIsland(map){
 const i=map.chapter,c=VOYAGE[i],r=makeRng(4351+c.id+map.layout*379)
 makeRoute(i,map)
 const land=new Soup()
 yield* waterfront(land,r,c)
 yield* decorateRoad(land,r,c,map)
 yield* districtLandmarks(land,r,c,map)
 yield
 map.group.add(solid(land))
}

function buildIsland(i){
 const c=VOYAGE[i],map=prepareIsland(i)
 soupRng=map.rng.clone()
 // Cached scenery owns the doors and banners. Every run owns its towers,
 // soldiers and fire emitters, including the delayed fires in the finale.
 G.group=new THREE.Group()
 G.terrain=map.group
 R.scene.add(G.terrain,G.group)
 G.district=map.district;G.routes=map.routes;G.objective=map.objective
 G.houses=map.houses;G.keep=map.keep;G.bases=map.bases;G.doors=map.doors;G.bolt=map.bolt;G.standard=map.standard
 G.pads=map.pads.map(p=>({...p,kind:-1,level:0,guards:[]}))
 G.wallGuard=map.wallGuard.map(a=>({...a}))
 const fires=new Map(map.fires.map(spec=>[spec,addFlame(spec)]))
 G.beacon=fires.get(map.beacon)
 G.burns=map.burns.map(({f,at})=>({f:fires.get(f),at}))
 LT.beaconPos=G.beacon
 LT.beaconBase=136;LT.beaconOn=1;LT.beaconLevel=1
 LT.envK=1;G.gateLamps=map.lamps;G.streetLamps=map.streetLamps;LT.envSrc=G.gateLamps
 // The horse and sea persist. Only their pose, visibility and palette change.
 if(!G.horse){
  G.horse=makeHorse()
  G.sea=seaFloor()
  R.scene.add(G.horse.rig,G.sea)
 }
 MAT.water.color.set(c.sea)
 // Ground cover and haze are part of the same terrain material, not overlays.
 const cover=.13
 SH.uCover.value.set(cover,.55,.44,.22)
 SH.uCoverCol.value.copy(new V(...C(0x9a4023)))
 R.mats.atmo.uniforms.uMist.value.set(-.3,.5,.51,.1)
 LT.fill.color.set(0xab4127)
 LT.moon.position.set(14,44,-34); LT.moon.color.set(c.moon)
 LT.moon.intensity=1.61
 LT.hemi.color.set(0x94afe0)
 LT.shadowsAt=-1
}
