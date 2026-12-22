// The walls of Troy and the two leaves of the gate.
function fortress(town,r,c,map,fire){
 const [gateU,gateV]=map.district.gate,chalk=C(0xb3967d),flag=trojan
 function wall(u,w,h,d,v){
  town.box(w,h+.21,d,u,h/2-.15,v,basalt,masonry)
  const rows=Math.round(h/.54),dy=h/rows
  for(let j=0;j<rows;j++){
   for(let a=-w/2;a<w/2-.01;){
    const width=Math.min(w/2-a,a===-w/2&&j%2?.67:1.34)
    town.box(width-.02,dy-.023,d+.14,u+a+width/2,(j+.5)*dy,v,mulC(chalk,r.range(.74,1.08)),masonry)
    a+=width
   }
  }
  town.box(w+.19,.24,d+.29,u,h,v,stone,masonry)
  for(let i=0;i<Math.floor(w);i++)town.box(.59,.66,.42,u+i-(Math.floor(w)-1)*.5,h+.38,v+d/2-.11,stone,masonry)
 }
 const left=-12.68,right=12.68
 for(const side of [-1,1]){
  const start=gateU+side*4.37,end=side<0?left:right
  wall((start+end)/2,Math.abs(end-start),2.81,1.65,gateV)
  // Smaller round-headed posterns flank the square principal gate.
  const u=side*14.4
  wall(u-side*2.48,1.59,3.26,2.16,gateV)
  wall(u+side*2.56,1.86,3.26,2.16,gateV)
  wall(side*18.01,1.45,2.31,1.48,gateV)
  town.box(4.62,.47,1.66,u,3.34,gateV,basalt,masonry)
  town.box(4.74,.18,1.91,u,3.65,gateV,bone,masonry)
  for(let i=-4;i<=4;i++){
   const a=i*.357
   town.box(.599,.61,1.81,u+1.69*Math.sin(a),1.55+1.69*Math.cos(a),gateV,i===0?brass:stone,{r:[0,0,-a],l:L_MASON})
  }
  for(const k of [-1,1]){
   const t=u+k*2.46
   banner(town,t,3.27,gateV+1.21,.88,1.38,red)
   const [x,z]=court(t,gateV)
   town.cyl(.36,.36,t,3.47,gateV,bronze,{rt:1.42,...metal})
   fire(x,3.65,z,.76)
  }
  for(let k=-1;k<=1;k++)town.box(.6,.54,.44,u+k,3.96,gateV+.58,stone,masonry)
 }
 for(const [u,h] of [[gateU-3.21,4.98],[gateU+3.21,4.98]]){
  const wide=2.76
  wall(u,wide,h,wide,gateV)
  town.box(wide+.14,.26,wide+.18,u,h-.68,gateV,basalt,masonry)
  banner(town,u,h-.06,gateV+wide*.5+.19,1.14,2.04,flag)
  town.cyl(.052,2.4,u,h+1,gateV,wood,timber)
  town.cone(.129,.33,u,h+2.34,gateV,brass,metal)
  banner(town,u+.54,h+2.15,gateV,1.07,.82,flag)
  const [x,z]=court(u,gateV+wide*.5+.49)
  town.cyl(.33,.39,u,2.24,gateV+wide*.5+.49,bronze,{rt:1.53,...metal})
  fire(x,2.41,z,.88)
 }
 town.box(4.35,.67,1.68,gateU,3.92,gateV,stone,masonry)
 town.box(4.32,.16,1.82,gateU,4.29,gateV,brass,metal)
 for(let i=-1;i<=1;i++)town.box(.64,.62,.59,gateU+i*1.24,4.59,gateV+.51,stone,masonry)
 const standard=new Soup()
 banner(standard,0,0,0,1.26,1.46,flag)
 map.standard=solid(standard)
 const [sx,sz]=court(gateU,gateV+1.07)
 map.standard.position.set(sx,4.98,sz);map.standard.rotation.y=PI/4
 map.standard.scale.y=1
 map.group.add(map.standard)
 town.box(4.11,.11,8.72,gateU,0,gateV-1.16,C(c.road),{l:L_COBBLE})
 const [x,z]=court(gateU,gateV)
 const gate=new THREE.Group()
 gate.position.set(x,.11,z);gate.rotation.y=PI/4
 map.doors=[]
 for(const side of [-1,1]){
  const t=new Soup()
  for(let j=0;j<6;j++)t.box(.303,3.55,.29,-side*(j+.5)*.309,1.77,0,j%2?wood:bronze,timber)
  for(let j=0;j<3;j++){
   const y=.46+j*1.32
   t.box(1.84,.19,.39,-side*.93,y,0,dark,metal)
   for(let i=0;i<5;i++)t.ico(.065,-side*(.17+i*.37),y,.21,brass)
  }
  t.box(.13,3.48,.34,-side*1.76,1.77,0,brass,metal)
  const m=solid(t);m.position.x=side*1.86;gate.add(m);map.doors.push({m,side})
 }
 const bolt=new Soup()
 bolt.box(3.46,.29,.31,0,0,0,wood,timber)
 for(const k of [-1,1]){
  bolt.box(.14,.34,.351,1.56*k,0,0,bronze,metal)
  bolt.ico(.084,.68*k,0,.185,brass)
 }
 map.bolt=solid(bolt)
 map.bolt.position.set(0,1.52,.38)
 gate.add(map.bolt)
 map.group.add(gate)
}


function* districtLandmarks(land,r,c,map){
 function fire(x,y,z,size){
  const spec={x,y,z,size,embers:2.09,layers:2,glow:1,smoke:1.6}
  map.fires.push(spec)
  return spec
 }
 const s=new Soup(),{target:[tu,tv]}=map.district
 const [tx,tz]=court(tu,tv)
 map.objective={x:tx,z:tz}
 map.bolt=null;map.burns=[];map.doors=[];map.standard=null
 map.lamps=[]
 const lamp=(u,v,h,intensity,color=0xff8638)=>{
  const [x,z]=court(u,v)
  map.lamps.push({x,y:h,z,d:10,I:intensity,c:color,flick:true})
 }
 function flame(u,v,y,size){
  const [x,z]=court(u,v)
  return fire(x,y,z,size)
 }
 function brazier(u,v){
  s.cyl(.21,1.22,u,.62,v,basalt,{...masonry,rt:.73})
  s.cyl(.28,.32,u,1.35,v,bronze,{rt:1.46,...metal})
  flame(u,v,1.52,.59)
 }
 function dwelling(u,v,w,d,h,roof,angle=0,burn=0){
  const t=new Soup()
  t.box(w+.24,.43,d+.27,0,.21,0,basalt,masonry)
  t.box(w,h,d,0,h/2,0,mulC(stone,r.range(.6,.97)),masonry)
  t.box(.66,1.34,.12,0,.69,d/2,wood,timber)
  for(const k of [-1,1]){
   t.box(.41,.58,.09,k*w*.32,h*.63,d/2,leather,timber)
   t.box(.27,.44,.1,k*w*.32,h*.63,d/2+.01,brass,{emis:.44})
   t.box(w*.58,.22,d+.44,k*w*.258,h+.29,0,roof,{r:[0,0,-k*.39],l:L_SLATE})
  }
  t.box(.181,.65,d,.08,h-.37,0,bronze)
  t.box(.42,.84,.46,w*.27,h+.43,-d*.18,basalt,masonry)
  s.merge(t,{p:[u,0,v],ry:angle})
  if(burn){
   for(const k of [-1,0,1]){
    const f=flame(u+k*.73,v+k*.36,h+.46,k?1.18:1.69)
    f.on=0;f.smoke=3.2;f.g=.32;f.b=.086;f.glow=.7;f.r=.92;map.burns.push({f,at:burn+(k+1)*.43})
   }
  }
 }
 function tent(u,v,scale){
  const a=new Soup()
  for(const side of [-1,1]){
   a.box(2.57,.081,3.26,side*.82,.99,0,side<0?stone:bone,{l:L_CLOTH,r:[0,0,-side*.885]})
   a.box(.29,.091,3.31,side*1.42,.36,0,red,{l:L_CLOTH,r:[0,0,-side*.885]})
  }
  beam(a,[0,.01,1.61],[0,2.47,1.61],.075,wood)
  banner(a,.48,2.43,1.62,.88,.69,red)
  s.merge(a,{p:[u,0,v],s:scale,ry:r.range(-.45,.45)})
 }
 // The wall divides the Greek camp from the streets of Troy.
 for(let u=-23;u<=23;u++){
  if(u%8===0)yield
  for(let v=-5;v<=23;v++){
   if(Math.abs(u)+Math.abs(v)>23)continue
   s.box(.993,.091,.993,u,-.042,v,mulC(C(c.road),r.range(.52,.74)),{l:L_COBBLE})
  }
 }
 yield
 fortress(s,r,c,map,fire)
 yield
 const shrine=map.layout===1?-1:1
 s.merge(temple(1.07,C(0x953d29)),{p:[shrine*7.98,0,-10.81],ry:-shrine*.19})
 for(const side of [-1,1]){
  if(side!==shrine){
   tent(side*6.79,-9.46,1.13)
   tent(side*10.68,-8.91,.91)
   tent(side*5.61,-13.93,.92)
  }
  tent(side*3.53,-17.68,.79)
  for(let j=0;j<3;j++){
   const x=side*(3.28+j*.98)
   s.box(.92,.78,.77,x,.39,-8.34,wood,timber)
   for(const d of [-.25,.25])s.box(.074,.83,.83,x+d,.4,-8.34,bronze)
  }
  brazier(2.31*side,-7.04);lamp(2.31*side,-6.85,3.22,41)
 }
 // Fires belong to individual houses and are lit only in the fall scene.
 for(const [u,v,h,t] of [[-5.73,-2.48,2.43,14.21],[5.73,-2.48,2.65,15.62],[9.59,-2.48,3.25,17.38],[-9.59,-2.48,2.86,18.1]]){
  dwelling(u,v,2.73,2.24,h,u<0?C(0xb94e2f):C(0xb23b25),u<0?.07:-.07,t)
 }
 lamp(-.64,2.68,3.67,24)
 yield
 function cypress(u,v,h){
  s.cyl(.093,h*.45,u,h*.22,v,wood,timber)
  const leaf=r.pick([C(0x3f5939),C(0x496347),C(0x788247)])
  s.cyl(.28,h*.46,u,h*.43,v,leaf,{n:7,rt:1.64})
  s.cone(.5,h*.53,u,h*.89,v,mulC(leaf,1.17),{n:7})
 }
 function stall(u,v,side){
  const cloth=r.pick([red,C(0x2e7b82),C(0xc67b34)])
  const t=new Soup()
  for(const x of [-.94,.94])for(const z of [-.58,.58])t.cyl(.055,1.43,x,.72,z,wood,timber)
  for(let i=-3;i<=3;i++){
   const dye=i%2?cloth:bone
   t.box(.316,.08,1.71,.315*i,1.45,0,dye,{r:[.11,0,0],l:L_CLOTH})
   t.box(.316,.28,.08,.315*i,1.23,.81,dye,{l:L_CLOTH})
  }
  t.box(2.03,.66,.65,0,.33,.39,wood,timber)
  for(let i=0;i<13;i++)t.ico(.13,r.range(-.88,.88),.75,r.range(.16,.6),i%3?brass:red)
  s.merge(t,{p:[u,0,v],ry:side*.38})
 }
 function fountain(u,v){
  s.cyl(1.19,.39,u,.21,v,stone,{...masonry,n:12})
  s.cyl(.96,.066,u,.41,v,C(0x338b98),{emis:.37,n:12})
  s.cyl(.29,1.03,u,.74,v,bronze,{rt:.66,...metal})
  s.cyl(.59,.19,u,1.27,v,bone,{n:10,rt:1.31})
  s.ico(.21,u,1.49,v,brass)
 }
 // Populate the space between curves. Props never occupy a road or a site.
 const placed=[]
 function clear(u,v,size){
  if(Math.abs(u)+Math.abs(v)+size*1.42>23.8||v-size<-.92)return false
  const [x,z]=court(u,v)
  if(map.roads.some(road=>road.near(x,z).d<size+1.26)||
     map.pads.some(p=>dist2(x,z,p.x,p.z)<(size+1.4)**2)||
     placed.some(p=>dist2(x,z,p.x,p.z)<(size+p.size+.2)**2))return false
  placed.push({x,z,size})
  return true
 }
 for(const [side,flank] of [[-1,map.district.west],[1,map.district.east]]){
  const market=flank===flanks[0],orchard=flank===flanks[1]
  const sites=[]
  for(let v=1;v<15;v+=1.1)for(let a=7.1;a<22;a+=1.26)sites.push({u:side*a,v,weight:r.range(0,1)})
  sites.sort((a,b)=>a.weight-b.weight)
  let details=0
  for(const {u,v} of sites){
   if(!clear(u,v,1.31))continue
   if(market)stall(u,v,side)
   else if(orchard&&!details)fountain(u,v)
   else if(orchard){
    s.cyl(1.18,.32,u,.16,v,stone,{...masonry,n:8})
    for(const x of [-.63,0,.63])cypress(u+x,v+.28*Math.cos(x*5),x?1.27:2.4)
   }else dwelling(u,v,1.84,1.52,r.range(1.28,1.94),C(0x377085),side*.12)
   details++
  }
  for(const {u,v} of sites){
   if(!clear(u,v,.54))continue
   if(market&&r()<.49){
    s.box(.89,.65,.65,u,.34,v,wood,timber)
    s.box(.68,.51,.53,u,.96,v,bronze,timber)
   }else if(orchard||r()<.47)cypress(u,v,r.range(1.58,2.86))
   else{
    s.cyl(.43,.86,u,.48,v,wood,timber)
    for(const y of [.21,.69])s.cyl(.448,.072,u,y,v,bronze,metal)
   }
  }
  lamp(side*14.4,-3.51,2.84,42);lamp(side*10.7,6,2.73,28)
  yield
 }
 // The inner bastion, with blue standards on both sides of the last arch.
 s.box(4.87,3.21,2.19,tu,1.55,tv,basalt,masonry)
 for(const side of [-1,1]){
  s.box(1.23,3.17,2.42,tu+side*1.77,1.6,tv,stone,masonry)
  banner(s,tu+side*1.7,2.98,tv+1.26,.87,1.84,trojan)
 }
 for(const k of [-1,1]){
  s.box(2.31,1.27,.14,tu,.63,tv+k*1.12,dark)
  s.cyl(1.16,.18,tu,1.25,tv+k*1.12,dark,{n:14,r:[PI*.5,0,0]})
  for(let j=-4;j<=4;j++){
   const a=j*PI/9
   s.box(.474,.48,.49,tu+1.34*Math.sin(a),1.29+1.34*Math.cos(a),tv+1.12*k,stone,{r:[0,0,-a],l:L_MASON})
  }
 }
 s.box(5.11,.24,2.58,tu,3.26,tv,bone,masonry)
 s.cyl(.72,.71,tu,3.7,tv,bronze,{rt:1.38,...metal})
 lamp(tu,tv-1.6,4.18,63)
 // A permanent manned parapet guarantees a source for volleys after
 // the last buildable arrow tower is sold or stunned.
 map.wallGuard=map.district.wall.map(([u,v])=>{
  const h=3.22
  s.cyl(1.14,h,u,h*.5,v,stone,{n:10,...masonry})
  s.cyl(1.23,.23,u,h-.42,v,basalt,{n:10,...masonry})
  s.cyl(1.29,.21,u,h,v,bone,{n:10,...masonry})
  for(let k=0;k<10;k++){
   const a=k*TAU/10
   s.box(.445,.48,.36,u+1.07*Math.sin(a),h+.31,v+1.07*Math.cos(a),stone,{r:[0,a,0],l:L_MASON})
  }
  banner(s,u,h-.29,v+1.22,1.15,1.91,trojan)
  return placeActor(extra({ally:true,archer:true,size:1.02}),u,v,-.42,h+.12)
 })
 map.beacon=flame(tu,tv,4.08,1.19)
 map.beacon.smoke=1.15
 s.cyl(.067,3.14,tu-1.82,1.63,tv+.61,wood)
 banner(s,tu-1.43,3.19,tv+.62,.94,1.14,trojan)
 yield
 land.merge(s,{ry:PI/4})
}
function coastalLights(){
 const p=G.horse.rig.position
 const [u,v]=G.district.gate||[0,0]
 const [a,b]=court(u-3.21,v+2.38),[d,e]=court(u+3.21,v+2.38)
 const king=!G.cover&&!G.epilogue&&G.king
 const lamps=[[p.x+2.24,4.26,p.z+3.51,G.horse.rig.visible?69:0,0xffb765],[p.x+3.49,8.87,p.z+.19,G.horse.rig.visible?33:0,0xffc686],
  [a,3,b,G.doors.length?25:0,0xff973f],[d,3,e,G.doors.length?25:0,0xff973f],
  king?[king.x+1.28,3.86,king.z+2.36,7.1,0xffba63]:[0,0,0,0,0xffb464]]
 // Reuse the horse lights for the commander when he is in the field.
 if(king){
  lamps[0]=G.door===0
   ?[king.x-1.62,king.y+2.92,king.z-.38,17,0xffbb77]
   :[king.x+1.91,king.y+2.85,king.z-.37,15,0xffb662]
  lamps[1]=[king.x-.62,king.y+2.87,king.z+1.5,11,0x95c6ff]
 }
 for(const [index,[x,y,z,strength,color]] of lamps.entries()){
  const l=LT.torches[index].l
  l.position.set(x,y,z);l.color.setHex(color);l.distance=king&&index<2?3.1:9;l.intensity=strength*(.95+.11*Math.sin(G.anim*7+index))
 }
}
