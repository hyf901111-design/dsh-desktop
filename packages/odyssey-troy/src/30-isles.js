// Distances are measured on a continuous route. The road, pathing, range
// checks and tower foundations all share one coordinate system.
// Fortress coordinates run along (u) and across (v) the processional way.
function court(u,v){return [(u+v)*Math.SQRT1_2,(v-u)*Math.SQRT1_2]}
// Paths are in local street coordinates. The last point is always a
// Trojan objective; the horse is scenery or an enemy entrance.
const districts=[
 {horse:[-3.41,-1.37,1],wall:[[3.8,-5.59],[8.63,-5.59]],target:[11,-3.16],path:[[-13.14,-2.91],[-11.79,1.55],[-8.4,4.29],[-6.72,7.19],[-3.22,7.47],[.46,10.7],[4.36,9.82],[6.92,6.75],[5.83,3.29],[6.52,.41],[9.34,-2.13]],
  pads:[[-13.63,3.06],[-8.05,1.37],[-4.53,4.69],[-.52,6.56],[-5.5,10.04],[3.38,4.94],[3.52,1.9],[9.51,5.61],[2.8,13.16],[-2.76,12.03],[-10.76,6.35],[9.05,1.5]]},
 {horse:[-6.32,-3.87,.92],wall:[[7.19,-5.57]],target:[10.44,-3.67],path:[[-6.66,-1.3],[-9.97,.8],[-10.22,4.44],[-6.7,6.37],[-2.97,4.7],[-1.25,1.21],[1.42,.76],[3.19,3.67],[1.11,8.32],[3.23,10.26],[6.37,9.19],[8.83,5.69],[8.93,1.26],[9.72,-1.79]],
  pads:[[-12.82,1.71],[-7.12,3],[-7.19,9.06],[-3.5,8.09],[-3.78,.85],[.21,4.74],[4.44,-.23],[5.93,4.27],[4.71,12.51],[-1.88,10.49],[11.43,3.79],[11.96,-.19]]},
 {horse:[-3.95,2.41,.97],wall:[[13.33,3.27]],gate:[0,-4.93],target:[10.27,3.69],path:[[0,-4.92],[0,-1.85],[-2.01,.21],[-6.67,.34],[-9.02,2.78],[-7.97,6.14],[-4.79,7.16],[-1.72,5.64],[1.02,2.14],[3.57,2.75],[4.24,6.32],[2.56,9.58],[4.75,10.15],[7.34,7.46],[9.07,5.13]],
  pads:[[-2.46,-2.39],[-3.91,3.1],[-8.15,-2.24],[-6.49,4.09],[-5.81,9.97],[.7,6.74],[2.71,-.61],[6.82,3.55],[-.38,10.64],[4.06,13.1],[-11.52,4.44],[8.95,.45]]}
]
function makeRoute(i,map) {
 const {path,pads}=map.district=districts[i]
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
 map.route={L,pos,near}
 map.pads=pads.map(([u,v],id)=>{
  const [x,z]=court(u,v)
  return {id,x,z,s:near(x,z).s}})
}
function* decorateRoad(s,r,c,map) {
 const {L,pos}=map.route
 const sand=mulC(C(c.road),1.28)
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
 const bases=map.district.gate?new Soup():s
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
 map.bases=map.district.gate?solid(bases):null
 if(map.bases)map.group.add(map.bases)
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
   const flat=map.chapter>0||Math.abs(x+z)<5.5||map.pads.some(p=>dist2(p.x,p.z,x,z)<1.9)
   const h=flat?0:Math.min(.6,smooth(1.13,3,map.route.near(x,z).d)*Math.max(0,m-.26)*.86)
   const y=-.06+.085*m+h-.25*smooth(.945,1,edge)
   const col=mulC(mixC(soil,green,smooth(.34,.64,m)),(.71+.55*m)*r.range(.85,1.03))
   grid[i][j]=[x,y,z,col]
   if(i&&j)s.quad(grid[i-1][j-1],grid[i-1][j],grid[i][j],grid[i][j-1],soil,L_DIRT,.93)
  }
 }
 s.box(26.27,2.7,26.3,0,-1.55,0,rock,{l:L_ROCK})
 for(let k=0;k<4;k++){
  for(let j=0;j<41;j++) {
   if(j%6===0)yield
   const a=k*HPI, h=r.range(1.95,3.23),d=j*.65-13
   const x=Math.sin(a)*13.14+Math.cos(a)*d,z=Math.cos(a)*13.14-Math.sin(a)*d
   s.cyl(r.range(.78,1.28),h,x,-2.75+h/2,z,mulC(rock,r.range(.67,1.1)),{n:r.int(5,8),l:L_ROCK,rt:r.range(.54,.89),grad:[-1.3,.8,.38],r:[r.range(-.12,.12),r()*TAU,0]})
   s.rock(r.range(.29,.94),x,-.01,z,r.pick([rock,rock,soil]),{sq:.54})
   for(let m=0;m<3;m++)s.rock(r.range(.3,1.36),x+Math.sin(a)*r.range(.65,2.14),-2.44,z+Math.cos(a)*r.range(.65,2.13),rock,{d:0})
  }
 }
 const tree=(x,z,h,leaf)=>{
  s.cyl(.11*h,h,x,.45*h,z,wood,{rt:.42,n:5,l:L_WOOD})
  for(let j=0;j<4;j++){
   const w=.31*h*(1-.16*j)
   s.ico(w,x+r.range(-.07,.07),h*(.52+.26*j),z,r.pick([leaf,mulC(leaf,.7),mulC(leaf,1.24)]),{d:0,sc:[.65,1.97,.68],sway:.5+j*.17,grad:[-.5,.4,.51]})
  }
 }
 for(let i=0;i<1380;i++){
  if(i%100===0)yield
  const x=r.range(-12.93,12.93),z=r.range(-12.98,12.98)
  if(map.chapter>=1||Math.abs(x+z)<5.5||x+z< -6.8||(z< -7.4 && x> -9.3 && x<8.5)||map.pads.some(p=>dist2(p.x,p.z,x,z)<2.2))continue
  const d=map.route.near(x,z).d
  if(d<1.28)continue
  if(i<320 && d>2.45 && ((x<-7.8&&z<3.5)||z<-8.4||(z>9.81&&x>7.7)||x>11.2)){
   const blocking=map.pads.some(p=>{
    const dx=x-p.x,dz=z-p.z
    return dx*dx+dz*dz<11 || (Math.abs(dx-dz)<2.6 && dx+dz>0 && dx+dz<8)
   })
   if(blocking)continue
   if((x+z<-12||z<-10)&&r.chance(.67)){
    s.rock(r.range(1.12,2.6),x,.28,z,rock,{sq:r.range(1.15,map.chapter===1?3:1.7),grad:[-1,1,.51]})
   }else if(r.chance(.52))tree(x,z,r.range(.96,2.96),mulC(green,.58))
   continue
  }
  const scale=r.range(.08,.43),h=Math.max(0,(fbm(x*.29,z*.29,123)-.26)*.86*smooth(1.13,3,d))
  if(r.chance(.39))s.rock(scale,x,h*.8,z,mulC(rock,r.range(.8,1.2)),{d:0})
  else if(r.chance(.15)){
   for(let j=0;j<6;j++)s.ico(scale*.7,x+r.range(-.3,.3),h+r()*.29,z+r.range(-.3,.3),r.chance(.19)?(C(0xdf7937)):green,{d:0,sway:.5})
  }else for(let j=0;j<4;j++)s.cone(.045,r.range(.17,.48),x+r.range(-.12,.14),h+.1,z+r.range(-.13,.11),mulC(green,r.range(.67,1.52)),{n:3,sway:.48,r:[r.range(-.52,.51),r(),r.range(-.43,.44)]})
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
 const i=map.chapter,c=VOYAGE[i],r=makeRng(4351+c.id)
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
 preferredIsland=(i+1)%VOYAGE.length
 // Cached scenery owns the doors and banners. Every run owns its towers,
 // soldiers and fire emitters, including the delayed fires in the finale.
 G.group=new THREE.Group()
 G.terrain=map.group
 R.scene.add(G.terrain,G.group)
 G.district=map.district;G.route=map.route;G.objective=map.objective
 G.bases=map.bases;G.doors=map.doors;G.bolt=map.bolt;G.standard=map.standard
 G.pads=map.pads.map(p=>({...p,kind:-1,level:0,guards:[]}))
 G.wallGuard=map.wallGuard.map(a=>({...a}))
 const fires=new Map(map.fires.map(spec=>[spec,addFlame(spec)]))
 G.beacon=fires.get(map.beacon)
 G.burns=map.burns.map(({f,at})=>({f:fires.get(f),at}))
 LT.beaconPos=G.beacon
 LT.beaconBase=i===0?405:122;LT.beaconOn=1;LT.beaconLevel=1
 LT.envK=1;LT.envSrc=map.lamps
 // The horse and sea persist. Only their pose, visibility and palette change.
 if(!G.horse){
  G.horse=makeHorse()
  G.sea=seaFloor()
  R.scene.add(G.horse.rig,G.sea)
 }
 MAT.water.color.set(c.sea)
 // Ground cover and haze are part of the same terrain material, not overlays.
 const cover=[.08,.1,.13][i]
 SH.uCover.value.set(cover,.55,.44,.22)
 SH.uCoverCol.value.copy(new V(...C([0x6c593d,0x49485c,0x9a4023][i])))
 R.mats.atmo.uniforms.uMist.value.set(-.3,.5,[.49,.7,.51][i],.1)
 LT.fill.color.set([0x42598d,0x495994,0xab4127][i])
 LT.moon.position.set(14,44,-34); LT.moon.color.set(c.moon)
 LT.moon.intensity=1.61
 LT.hemi.color.set(0x8597cc)
 LT.shadowsAt=-1
}
