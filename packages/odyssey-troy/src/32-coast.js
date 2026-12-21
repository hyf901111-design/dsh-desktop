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
 const left=-17.5-gateV,right=17.5+gateV
 for(const side of [-1,1]){
  const start=gateU+side*4.37,end=side<0?left:right
  wall((start+end)/2,Math.abs(end-start),2.81,1.65,gateV)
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
 if(map.chapter===4){
  const bolt=new Soup()
  bolt.box(3.46,.29,.31,0,0,0,wood,timber)
  for(const k of [-1,1]){
   bolt.box(.14,.34,.351,1.56*k,0,0,bronze,metal)
   bolt.ico(.084,.68*k,0,.185,brass)
  }
  map.bolt=solid(bolt)
  map.bolt.position.set(0,1.52,.38)
  gate.add(map.bolt)
 }
 map.group.add(gate)
}


function* districtLandmarks(land,r,c,map){
 function fire(x,y,z,size){
  const spec={x,y,z,size,embers:2.09,layers:2,glow:1,smoke:1.6}
  map.fires.push(spec)
  return spec
 }
 const s=new Soup(),i=map.chapter,{target:[tu,tv]}=map.district
 const [tx,tz]=court(tu,tv)
 map.objective={x:tx,z:tz}
 map.bolt=null;map.burns=[];map.doors=[];map.standard=null
 map.lamps=[];map.lantern=fire(20,0,0,.5);map.lantern.on=+(i===3)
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
 function stall(u,v,color,angle){
  const a=new Soup()
  a.box(2.54,.82,1.32,0,.41,0,wood,timber)
  for(const k of [-1,1])for(const j of [-1,1])a.cyl(.057,2.44,1.15*k,1.22,j*.59,bronze,timber)
  for(let n=-3;n<=3;n++){
   a.box(.411,.11,1.99,n*.411,2.32,0,n%2?color:bone,{l:L_CLOTH,r:[.18,0,0]})
   a.box(.411,.34,.06,n*.411,2.01,.96,n%2?color:bone,{l:L_CLOTH})
  }
  for(let j=0;j<21;j++)a.ico(.135,r.range(-1,1),.94,r.range(-.52,.52),r.pick([red,brass,C(0x758a43)]))
  for(let k=0;k<3;k++){
   a.cyl(.234,.73,1.57,.41,k*.52,bronze,{rt:.52})
   a.cyl(.163,.095,1.57,.78,k*.52,brass)
  }
  s.merge(a,{p:[u,0,v],ry:angle})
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
 // Only inside the walls is the ground paved throughout.
 if(i===1||i>=3){
  for(let u=-17;u<=17;u++)for(let v=-17;v<=17;v++){
   if(v===-17&&u%8===0)yield
   if(Math.abs(u)+Math.abs(v)>17||i===4&&v< -5)continue
   s.box(.993,.091,.993,u,-.042,v,mulC(C(c.road),r.range(.58,.78)),{l:i===1?L_MASON:L_COBBLE})
  }
 }
 yield
 if(map.district.gate)fortress(s,r,c,map,fire)
 yield
 if(i===0){
  for(const [u,v,k] of [[-10.1,-6.24,1],[-6.3,-8.6,1.1],[-2.72,-10.41,1.13]])tent(u,v,k)
  for(let j=0;j<5;j++){
   const u=-9+j*1.61,v=-5.38+.47*Math.cos(j)
   s.box(1.16,.66,.83,u,.36,v,wood,timber)
   s.box(.081,.69,.86,u-.32,.36,v,bronze)
   if(j===1)flame(u,v,.71,.7)
  }
  // First line of defence, with the siege road running below it.
  for(let j=0;j<11;j++){
   const u=.09+j
   s.box(.991,2.63,1.67,u,1.29,-5.59,stone,masonry)
   s.box(1,.19,1.91,u,2.64,-5.59,bone,masonry)
   s.box(.52,.71,.42,u,3.07,-4.96,stone,masonry)
   if(j%3===0)banner(s,u,2.57,-4.71,.84,1.42,trojan)
  }
  for(let j=0;j<16;j++){
   const u=-12+j*1.2
   for(let k=-2;k<=2;k++)s.box(1.167,.1,.74,u,.012,-1.37+k*.751,mulC(C(c.road),r.range(.61,.89)),{l:L_DIRT})
  }
  for(let j=0;j<3;j++)column(s,-12+j*.86,0,4.66,.23,1.59-j*.39,true)
  for(let j=0;j<4;j++)s.cyl(2.74-j*.22,.32,tu,.15+j*.3,tv,j===2?bronze:stone,{n:10,...masonry})
  for(let j=0;j<8;j++){
   const a=j*PI/4
   column(s,tu+Math.sin(a)*1.53,1.17,tv+Math.cos(a)*1.53,.236,2.68)
   if(j%2===0)banner(s,tu+Math.sin(a+.4)*1.72,3.84,tv+Math.cos(a+.4)*1.72,1,1.93,trojan,a+.4)
  }
  s.cyl(1.22,2.8,tu,2.48,tv,basalt,masonry)
  for(let j=0;j<3;j++)s.cyl(1.97-j*.16,.25,tu,4.05+j*.24,tv,j===1?bronze:bone,{n:12,...masonry})
  s.cyl(1.1,.75,tu,4.87,tv,bronze,{rt:1.5,n:12,...metal})
  lamp(-6,-4.2,2.72,85);lamp(.27,-5,3,91);lamp(-7,7.7,3,41)
 }else if(i===1){
  s.box(9.98,.73,5.6,1.64,.37,-8.62,basalt,masonry)
  s.merge(temple(1.43,trojan),{p:[1.64,.73,-8.62],ry:0})
  for(let j=0;j<6;j++)s.box(6.87,.129*(j+1),.56,1.64,.064*(j+1),-3.21-j*.52,stone,masonry)
  for(const u of [-10.41,-8.85,-7.28,-5.69,-4.12])column(s,u,0,-6.92,.33,3.67)
  s.box(7.48,.35,1.12,-7.25,3.98,-6.92,stone,masonry)
  for(const u of [-1.91,5.09]){brazier(u,-4.85);lamp(u,-4.42,2.36,127)}
  for(const side of [-1,1])column(s,tu+side*1.34,0,tv,.347,4.84)
  s.box(3.99,.36,1.47,tu,5.02,tv,wood,timber)
  s.cyl(.11,1.32,tu,4.18,tv,brass,metal)
  s.cyl(1.03,1.66,tu,3.37,tv,bronze,{rt:.5,...metal})
  s.cyl(1.14,.21,tu,2.51,tv,brass,metal)
  s.ico(.31,tu,2.26,tv,brass)
  lamp(tu-1.44,tv+1.5,2.35,58)
 }else if(i===2){
  // A gatehouse on the east bank, river pylons and one signal fire per span.
  for(const k of [-1,1]){
   column(s,tu,0,tv+1.47*k,.47,3.66)
   banner(s,tu-.53,3.41,tv+1.47*k,1.23,1.97,trojan,-.73)
  }
  s.box(1.89,.41,4.65,tu,3.95,tv,stone,masonry)
  s.box(2.11,.17,4.75,tu,4.23,tv,bronze,timber)
  for(const [u,v] of [[-3.58,-6.94],[3.48,-1.57],[-3.58,6.97]]){
   brazier(u,v);lamp(u,v,2.51,89)
  }
  for(const u of [-14.2,14.2])for(let i=0;i<5;i++)s.rock(.71,u+i*.19,.14,-7.71,C(c.rock),{sq:2.7})
 }else if(i===3){
  for(const [u,v] of [[-9,-5.6],[-5.69,-8.76],[-2.41,-9.54],[.72,-9.14],[9.13,-6.99],[13.24,.81],[4.18,-8.34],[6.72,-9.55]])dwelling(u,v,2.96,3.29,2.24+r()*1.4,red,r.range(-.53,.61))
  for(const [u,v,col,a] of [[-11.89,-1.79,red,.62],[-.98,-6.46,bronze,.09],[-1.17,4.34,C(0x287575),-.26],[4.94,5.21,red,-.18],[-.48,13.17,bronze,.18]]){stall(u,v,col,a);yield}
  for(const u of [-10,-2,3]){brazier(u,-5.16);lamp(u,-4.6,2.35,82)}
 }else{
  // The view in the last chapter faces out of Troy. The army waits
  // beyond the wall; the houses and the water tunnel are on the near side.
  for(const [u,v,h,t] of [[-5.55,-2.3,2.41,14.21],[5.66,-1.69,2.65,15.62],[9.42,-2.28,3.13,17.38],[-12.07,.28,2.44,18.1],[12.68,.55,2.37,19.93]])dwelling(u,v,2.83,2.43,h,red,u<0?.34:-.38,t)
  for(const side of [-1,1]){
   brazier(2.31*side,-7.04);lamp(2.31*side,-6.85,3.22,41)
  }
  lamp(-.64,2.68,3.67,21)
 }
 if(i>=3){
  // The last two exits lead to the same escape route by different streets.
  const exit=new Soup()
  if(i===3){
   for(const k of [-1,1])column(exit,k*1.29,0,0,.43,3.61)
   exit.box(3.79,.49,1.54,0,3.89,0,stone,masonry)
   banner(exit,0,4.46,.88,1.17,1.22,trojan)
  }else{
   exit.box(4.81,2.63,2.41,0,1.19,-.83,basalt,masonry)
   exit.box(2.38,2.57,.29,0,1.22,.46,dark)
   for(let j=-4;j<=4;j++){
    const a=j*.372
    exit.box(.64,.64,.6,1.52*Math.sin(a),1.16+1.52*Math.cos(a),.63,stone,{r:[0,0,-a],l:L_MASON})
   }
   for(const k of [-1,1])exit.box(.62,1.37,.66,k*1.57,.69,.61,stone,masonry)
   for(let j=0;j<4;j++)exit.box(1.67,.08,.51,0,.088,1+j*.53,C(0x265162),{emis:.07})
   for(const k of [-1,1])exit.box(.24,.31,2.27,k*.94,.142,1.84,stone,masonry)
  }
  s.merge(exit,{p:[tu,0,tv],ry:-.81})
 }
 yield
 // A permanent manned parapet guarantees a source for volleys after
 // the last buildable arrow tower is sold or stunned.
 map.wallGuard=map.district.wall.map(([u,v])=>{
  const h=i===0?4.01:3.22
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
 const top=[5.24,4.92,4.39,4.16,3.04][i]
 map.beacon=flame(tu,tv,top,i===0?1.78:.78)
 map.beacon.smoke=i===0?2.58:.84
 s.cyl(.067,3.14,tu-1.82,1.63,tv+.61,wood)
 banner(s,tu-1.43,3.19,tv+.62,.94,1.14,trojan)
 yield
 land.merge(s,{ry:PI/4})
}
function coastalLights(){
 const {x,y,z}=G.ship.position,p=G.horse.rig.position
 const [u,v]=G.district.gate||[0,0]
 const [a,b]=court(u-3.21,v+2.38),[d,e]=court(u+3.21,v+2.38)
 const king=G.king
 const lamps=[[p.x+2.24,4.26,p.z+3.51,G.horse.rig.visible?69:0,0xffb765],[p.x+3.49,8.87,p.z+.19,G.horse.rig.visible?33:0,0xffc686],
  [a,3,b,G.doors.length?G.chapter===4?25:58:0,0xff973f],[d,3,e,G.doors.length?G.chapter===4?25:58:0,0xff973f],
  king?[king.x+1.28,3.86,king.z+2.36,7.1,0xffba63]:[x+2.18,y+2.09,z+.32,G.ship.visible?21:0,0xffb464]]
 for(const [index,[x,y,z,strength,color]] of lamps.entries()){
  const l=LT.torches[index].l
  l.position.set(x,y,z);l.color.setHex(color);l.distance=9;l.intensity=strength*(.95+.11*Math.sin(G.anim*7+index))
 }
 G.lantern.x=x+3.67;G.lantern.y=y+1.29;G.lantern.z=z-1
}
