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
 // Continuous ramparts flank the one breach. The round watchtowers
 // are solid masonry down to the ground, with no side roads outside.
 for(const side of [-1,1]){
  const start=gateU+side*4.44,end=side<0?-49:24.25
  wall((start+end)/2,Math.abs(end-start),3.07,1.65,gateV)
  for(const d of side<0?[14.64,24.2,34.6]:[14.64,23.1]){
   const u=side*d,h=d<16?4.05:4.92
   town.cyl(1.48,h,u,h/2,gateV,chalk,{...masonry,rt:.89,n:14})
   for(const y of [.27,h-1.1,h-.21,h])town.cyl(y===h?1.56:1.48,.139,u,y,gateV,y<h-1?basalt:stone,{...masonry,n:14})
   for(let j=0;j<12;j++){
    const a=j*PI/6
    town.box(.48,.48,.35,u+1.34*Math.sin(a),h+.29,gateV+1.34*Math.cos(a),stone,{r:[0,a,0],l:L_MASON})
    if(j%2===0)town.box(.15,.62,.118,u+1.36*Math.sin(a),h-1.64,gateV+1.36*Math.cos(a),dark,{r:[0,a,0]})
   }
   const [x,z]=court(u,gateV)
   town.cyl(.37,.5,u,h+.33,gateV,bronze,{rt:1.39,...metal})
   fire(x,h+.6,z,.61)
  }
 }
 for(const [u,h] of [[gateU-3.21,4.98],[gateU+3.21,4.98]]){
  const wide=2.76
  wall(u,wide,h,wide,gateV)
  town.box(wide+.14,.26,wide+.18,u,h-.68,gateV,basalt,masonry)
  banner(town,u,h-.06,gateV+wide*.5+.19,1.14,2.04,flag)
  banner(town,u,h-.72,gateV-wide*.5-.19,1.19,2.19,flag,PI)
  for(const k of [-1,1]){
   town.box(.194,1.14,.27,u+k*.948,2.71,gateV-wide*.5,basalt,masonry)
   town.box(.234,4.4,.32,u+k*1.32,2.24,gateV-wide*.5,stone,masonry)
  }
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


// Jetties and sails follow the quay, away from the three fighting streets.
function harbourFront(town,v,trade,fire){
 const dock=new Soup(),boat=new Soup(),seaGlass=C(0x366d71)
 const sail=trade?seaGlass:C(0xb5492a),length=trade?1:.81
 for(let i=0;i<11;i++){
  dock.box(1.74,.138,.359,0,0,i*.38,wood,timber)
  if(i%5)continue
  for(const sign of [-1,1]){
   dock.cyl(.141,2.89,.79*sign,-1.125,i*.38,wood,timber)
   dock.cyl(.161,.079,.79*sign,.19,i*.38,bronze)
  }
 }
 for(let i=0;i<3;i++)dock.box(.63,.53,.51,.21*(i-1),.334+i*.041,1.32+.54*i,i===1?bronze:leather,timber)
 for(let i=-5;i<=5;i++){
  const x=i*.61,f=i/5,r=.94-f*f*.734,lift=.644*f*f
  boat.box(.669,.426,r*1.84,x,.165+lift,0,wood,timber)
  for(const k of [-1,1]){
   boat.box(.706,.438,.139,x,.339+lift,r*k,leather,{r:[0,k*.37*f,.327*f],l:L_WOOD})
   boat.box(.71,.116,.138,x,.575+lift,r*k,brass,{r:[0,k*.37*f,.327*f]})
   if(Math.abs(i)<4&&i%2){
    boat.cyl(.243,.095,x,.355+lift,k*(r+.08),i>0?sail:bone,{n:9,r:[HPI,0,0]})
    boat.ico(.086,x,.355+lift,k*(r+.154),brass)
   }
  }
 }
 boat.cyl(.084,4.68,0,2.59,0,wood,timber)
 boat.cyl(.063,4.74,0,4.28,0,wood,{r:[0,0,HPI],l:L_WOOD})
 for(const k of [-1,1]){
  beam(boat,[0,4.54,0],[3.28*k,1.22,0],.027,bronze)
  beam(boat,[3.11*k,.67,0],[3.31*k,1.89,0],.145,wood)
  boat.ico(.149,3.31*k,1.91,0,brass)
 }
 for(let j=-5;j<=5;j++){
  const x=j*.38,cloth=Math.abs(j)===5||j===0?sail:bone
  for(let k=0;k<4;k++){
   const a=(k+.5)/4
   boat.box(.39,.579,.081,x,4.21-a*2.06,.12+.441*Math.sin(PI*a),cloth,
     {r:[-.61*Math.cos(PI*a),0,0],l:L_CLOTH,sway:.26,emis:.102})
  }
 }
 for(const k of [-1,1]){
  beam(boat,[2.54*k,1.07,-.4],[1.07*k,2.09,-1.746],.039,bronze)
  for(let j=-2;j<=2;j++){
   boat.box(.54,.026,.087,j*1.24,.04,k*(1.27-j*j*.097),C(0x5892a0),{emis:.28,sway:.24})
  }
 }
 const e=portEdge(v)
 town.merge(dock,{p:[e-.13,-.12,v],ry:HPI})
 town.merge(boat,{p:[e+5.28,-2.28,v],ry:HPI-.05,s:length})
 const [x,z]=court(e+5.28,v)
 fire(x,-2.28+length*4.99,z,.32)
}
function* districtLandmarks(land,r,c,map){
 function fire(x,y,z,size){
  const spec={x,y,z,size,embers:2.09,layers:2,glow:1,smoke:1.6}
  map.fires.push(spec)
  return spec
 }
 let s=new Soup()
 const {target:[tu,tv]}=map.district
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
   const lit=k===Math.sign(u)
   t.box(.27,.44,.1,k*w*.32,h*.63,d/2+.01,lit?brass:basalt,{emis:lit?.44:0})
   t.box(.48,.089,.169,k*w*.32,h*.63-.323,d/2+.04,bronze)
   t.box(.118,h-.17,.139,k*w*.459,h*.5,d*.49,wood,timber)
   for(let j=-2;j<=2;j++)t.box(w*.577,.091,.073,k*w*.258,h+.419,j*d*.237,mulC(roof,1.18),{r:[0,0,-k*.39],l:L_SLATE})
   t.box(w*.58,.22,d+.44,k*w*.258,h+.29,0,roof,{r:[0,0,-k*.39],l:L_SLATE})
  }
  t.box(.182,.18,d+.52,0,h+.619,0,roof,{l:L_SLATE})
  t.tri([-w/2,h,d/2],[w/2,h,d/2],[0,h+.584,d/2],stone,L_MASON,.93)
  if(burn&&u<0){
   t.box(w+.16,.112,.51,0,1.48,d/2+.15,bronze,timber)
   for(const k of [-1,1])t.cyl(.086,1.36,k*w*.386,.743,d/2+.293,stone,masonry)
   if(u<-8)banner(t,0,h-.16,d/2+.09,.774,1.174,trojan)
  }else if(burn){
   t.box(1.06,.113,.553,0,1.432,d/2+.211,wood,timber)
   for(let j=-2;j<=2;j++)t.box(.206,.25,.453,j*.208,1.308,d/2+.298,j%2?bone:red,{l:L_CLOTH,r:[.223,0,0]})
  }
  for(const k of [-1,1]){
   t.box(.46,.71,.11,k*w*.266,h*.58,-d/2,wood,timber)
   t.box(.244,.52,.115,k*w*.266,h*.58,-d/2-.018,k<0?brass:dark,{emis:k<0?.633:0})
  }
  t.tri([w/2,h,-d/2],[-w/2,h,-d/2],[0,h+.584,-d/2],stone,L_MASON,.93)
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
 fortress(s,r,c,map,fire)
 yield
 const shrine=map.layout===1?-1:1
 for(const side of [-1,1]){
  if(side!==shrine){
   tent(side*6.79,-9.46,1.13)
   tent(side*10.68,-8.91,.91)
   tent(side*5.61,-13.93,.92)
  }
  for(let j=0;j<6;j++){
   if(side!==shrine&&j<2)continue
   tent(side*(5.36+3.7*j),-12.43+1.58*Math.sin(j*12.53+side),r.range(.8,1.12))
   tent(side*(4.2+3.7*j),-17.68,.79)
  }
  for(let j=0;j<3;j++){
   const x=side*(3.28+j*.98)
   s.box(.92,.78,.77,x,.39,-8.34,wood,timber)
   for(const d of [-.25,.25])s.box(.074,.83,.83,x+d,.4,-8.34,bronze)
  }
  brazier(2.49*side,-7.04);lamp(2.31*side,-6.85,3.22,41)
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
  s.merge(t,{p:[u,0,v],ry:PI+side*.38})
 }
 function fountain(u,v){
  s.cyl(1.19,.39,u,.21,v,stone,{...masonry,n:12})
  s.cyl(.96,.066,u,.41,v,C(0x338b98),{emis:.37,n:12})
  s.cyl(.29,1.03,u,.74,v,bronze,{rt:.66,...metal})
  s.cyl(.59,.19,u,1.27,v,bone,{n:10,rt:1.31})
  s.ico(.21,u,1.49,v,brass)
 }
 // Keep the foreground city blocks separate from the low, reverse-angle
 // view between the columns in the entry film.
 harbourFront(s,2.74,false,fire)
 harbourFront(s,12.72,true,fire)
 harbourFront(s,22.86,false,fire)
 land.merge(s,{ry:PI/4})
 s=new Soup()
 yield* buildWards(s,r,map,{cypress,stall,fountain,lamp})
 map.streetLamps=map.lamps.slice(-2)
 lamp(0,30.4,4.22,57,0xffb95b)
 map.streetLamps.push(map.lamps.at(-1))
 map.houses=solid(s)
 map.houses.rotation.y=PI/4
 map.group.add(map.houses)
 buildPalace(map,flame)
 yield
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
