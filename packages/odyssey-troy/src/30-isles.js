// Distances are measured on a continuous route. The road, pathing, range
// checks and tower foundations all share one coordinate system.
// Fortress coordinates run along (u) and across (v) the processional way.
function court(u,v){return [(u+v)*Math.SQRT1_2,(v-u)*Math.SQRT1_2]}
// The mill, the orchard and the port have different switchbacks. They
// have the same arch and plaza connections, so a run can pair any two.
// Tower sites belong to the street, never to a fixed screen coordinate.
const flanks=[
 {name:'市集',path:[[14.4,-8.06],[14.4,-2.49],[16.72,1.1],[16.12,4.17],[13.94,5.35],[10.1,4.21],[8.2,5.9],[8.75,9.16],[7.49,11.28],[4.19,11.26]],
  pads:[[12.1,1.5],[7.85,1.15],[12.61,7.88],[6.09,8.75],[7.06,14.39]]},
 {name:'月桂园',path:[[14.4,-8.06],[14.4,-2.69],[15.34,.77],[13.51,2.43],[9.52,2.09],[8.17,4.61],[10.69,7.36],[10.81,9.12],[8.62,10.69],[5.61,9.56],[3.03,10.02]],
  pads:[[12.42,-.34],[7.36,.46],[13.33,6.51],[7.32,7.55],[7.06,15]]},
 {name:'港湾',path:[[14.4,-8.06],[14.4,-2.11],[12.47,.45],[12.21,2.87],[14.41,5.63],[13.21,7.89],[10.78,8.42],[8.19,6.86],[6.61,7.76],[6.34,10.91],[4.62,12.6],[2.2,12.02]],
  pads:[[15.67,2.57],[8.47,1.25],[10.25,11.13],[9.98,4.55],[7.35,14.18]]}
]
const stronghold={horse:[-3.95,2.41,.97],wall:[[-3.28,19.12],[3.28,19.12]],gate:[0,-4.93],target:[0,19.42]}
const centerStreet=[[0,-8.06],[0,-1.86],[-1.1,.41],[-4.97,1.74],[-5.21,4.65],[-2.93,5.63],[2.11,2.19],[5.1,3.34],[5.08,6.23],[1.36,7.56]]
const keepWay=[[0,11.37],[-1.35,13.29],[-3.71,14.74],[-3.1,16.42],[0,17.35]]
const keepPads=[[-2.63,-2.04],[2.41,-.46],[2.52,4.62],[-2.45,8.53],[4.6,12.91],[.92,15.03]]
const siteCount=flanks[0].pads.length*2+keepPads.length
function defensePlan(index){
 const west=flanks[index],east=flanks[(index+1)%flanks.length]
 const reflect=points=>points.map(([u,v])=>[-u,v])
 const plaza=index===1?reflect(centerStreet):centerStreet
 const tail=keepWay
 const middle=keepPads.map(([u,v],j)=>[j<4&&index===1?-u:u,v])
 middle[4]=[[4.15,12.9],[-5.08,12.43],[4.07,13.97]][index]
 return {...stronghold,west,east,paths:[reflect(west.path),plaza,east.path],tail,
  pads:[...reflect(west.pads),...middle.slice(0,5),...east.pads,middle[5]]}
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
 const layout=map.layout??0
 const {paths,tail,pads}=map.district=defensePlan(layout)
 const last=roadCurve(tail),branches=paths.map(p=>roadCurve([...p,tail[0]]))
 // The branches share one physical stretch of street after the plaza.
 // S measures distance travelled, independent of the length of the lane.
 map.roads=[...branches,last]
 map.routes=branches.map((branch,lane)=>({
  lane,L:branch.L+last.L,
  pos(s,side=0){
   if(s>=branch.L)return last.pos(s-branch.L,side)
   const p=branch.pos(s,side)
   // Bring offset files to the same point at the junction without snapping.
   const d=branch.L-s
   if(side&&d<1.55){
    const q=branch.pos(s),a=last.pos(0,side),b=last.pos(0)
    const f=smooth(0,1.55,d)
    p.x=lerp(q.x+a.x-b.x,p.x,f);p.z=lerp(q.z+a.z-b.z,p.z,f)
   }
   return p
  },
  near(x,z){
   const a=branch.near(x,z),b=last.near(x,z)
   return a.d<=b.d?a:{s:branch.L+b.s,d:b.d}
  }
 }))
 map.pads=pads.map(([u,v],id)=>{
  const [x,z]=court(u,v)
  let best
  for(const route of map.routes){
   const point=route.near(x,z)
   if(!best||point.d<best.d)best={...point,route,lane:route.lane}
  }
  return {id,x,z,...best}
 })
}
function* decorateRoad(s,r,c,map) {
 const sand=mulC(C(c.road),1.28)
 for(const {L,pos} of map.roads){
  for(let d=0;d<L;d+=.32){
   const {x,z,dir}=pos(d)
   s.box(2.18,.095,.52,x,.001,z,mulC(sand,.39),{r:[0,dir,0],l:L_DIRT})
  }
  for(let k=-2;k<=2;k++){
   yield
   let d=r.range(0,.3)
   while(d<L) {
    const l=r.range(.38,.78),p=pos(d+l*.5,k*.4+r.range(-.025,.025))
    s.box(.384,.112,l-.019,p.x,.026+r.range(0,.018),p.z,mulC(sand,r.range(.82,1.2)),{r:[0,p.dir,0],l:L_COBBLE,emis:.057})
    d+=l
   }
  }
  yield
  for(let d=0;d<L;d+=.58)for(const k of [-1,1]){
   const p=pos(d,k*1.07)
   s.box(.113,.121,.519,p.x,.039,p.z,mulC(stone,.81),{r:[0,p.dir,0],l:L_ROCK,emis:.12})
  }
  for(let d=0;d<L;d+=.31) for(const k of [-1,1]){
   const p=pos(d,k*r.range(1.06,1.34))
   s.rock(r.range(.046,.16),p.x,.043,p.z,r.pick([stone,sand,basalt]),{d:0})
  }
  yield
 }
 // Brass sun paving distinguishes the shared killing ground.
 const [px,pz]=court(...map.district.tail[0])
 s.cyl(1.86,.118,px,.071,pz,stone,{l:L_COBBLE,n:24})
 for(const radius of [1.19,1.67])for(let i=0;i<24;i++){
  const a=i*TAU/24
  s.box(radius*.254,.055,.15,px+radius*Math.sin(a),.137,pz+radius*Math.cos(a),i%2?bronze:bone,{r:[0,a,0]})
 }
 const bases=new Soup()
 for(const p of map.pads) {
  const {x,z}=p
  bases.cyl(1.31,.16,x,.058,z,basalt,{n:12,l:L_MASON})
  bases.cyl(1.16,.16,x,.159,z,stone,{n:12,l:L_MASON})
  bases.cyl(.94,.025,x,.244,z,C(0xaf9376),{n:12,l:L_COBBLE})
  for(let j=0;j<12;j++){
   const a=TAU*j/12
   bases.box(.51,.12,.22,x+Math.sin(a)*1.1,.211,z+Math.cos(a)*1.1,mulC(stone,r.range(.72,1.08)),{r:[0,a,0],l:L_ROCK})
  }
  for(const a of [PI/4,-PI/4])bases.box(.15,.027,1.12,x,.267,z,basalt,{r:[0,a,0]})
 }
 // Reveal construction sites with the towers once the gate sequence ends.
 map.bases=solid(bases)
 map.group.add(map.bases)
}
function* promontory(s,r,c,map){
 const green=C(c.grass),soil=C(c.earth),rock=C(c.rock)
 const N=68, grid=[]
 for(let i=0;i<=N;i++){
  if(i%12===0)yield
  grid[i]=[]
  for(let j=0;j<=N;j++) {
   const a=i/N*2-1,b=j/N*2-1
   const x=a*islandSize+r.range(-.1,.1),z=b*islandSize+r.range(-.1,.1)
   const m=fbm(x*.29,z*.29,123), edge=Math.max(Math.abs(a),Math.abs(b))
   const y=-.06+.085*m-.25*smooth(.945,1,edge)
   const col=mulC(mixC(soil,green,smooth(.34,.64,m)),(.71+.55*m)*r.range(.85,1.03))
   grid[i][j]=[x,y,z,col]
   if(i&&j)s.quad(grid[i-1][j-1],grid[i-1][j],grid[i][j],grid[i][j-1],soil,L_DIRT,.93)
  }
 }
 const edge=islandSize-.11,count=Math.ceil(edge*2/.65)
 s.box(edge*2,2.7,edge*2,0,-1.55,0,rock,{l:L_ROCK})
 for(let k=0;k<4;k++){
  for(let j=0;j<count;j++) {
   if(j%6===0)yield
   const a=k*HPI, h=r.range(1.95,3.23),d=(j/count*2-1)*edge
   const x=Math.sin(a)*edge+Math.cos(a)*d,z=Math.cos(a)*edge-Math.sin(a)*d
   s.cyl(r.range(.78,1.28),h,x,-2.75+h/2,z,mulC(rock,r.range(.67,1.1)),{n:r.int(5,8),l:L_ROCK,rt:r.range(.54,.89),grad:[-1.3,.8,.38],r:[r.range(-.12,.12),r()*TAU,0]})
   s.rock(r.range(.29,.94),x,-.01,z,r.pick([rock,rock,soil]),{sq:.54})
   for(let m=0;m<3;m++)s.rock(r.range(.3,1.36),x+Math.sin(a)*r.range(.65,2.14),-2.44,z+Math.cos(a)*r.range(.65,2.13),rock,{d:0})
  }
 }
}
function seaFloor() {
 const water=new Soup(), col=WHITE
 for(let i=-30;i<30;i++)for(let j=-30;j<30;j++){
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
 yield* promontory(land,r,c,map)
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
 G.keep=map.keep;G.bases=map.bases;G.doors=map.doors;G.bolt=map.bolt;G.standard=map.standard
 G.pads=map.pads.map(p=>({...p,kind:-1,level:0,guards:[]}))
 G.wallGuard=map.wallGuard.map(a=>({...a}))
 const fires=new Map(map.fires.map(spec=>[spec,addFlame(spec)]))
 G.beacon=fires.get(map.beacon)
 G.burns=map.burns.map(({f,at})=>({f:fires.get(f),at}))
 LT.beaconPos=G.beacon
 LT.beaconBase=136;LT.beaconOn=1;LT.beaconLevel=1
 LT.envK=1;LT.envSrc=map.lamps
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
 LT.hemi.color.set(0x8597cc)
 LT.shadowsAt=-1
}
