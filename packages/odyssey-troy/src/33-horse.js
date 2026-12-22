// A wheeled siege horse. Local X is the direction of travel, +Z the hatch side.
function makeHorse(){
 const rig=new THREE.Group(),s=new Soup(),r=makeRng(1184)
 const oak=C(0xb9622a),goldOak=C(0xd68640),pitch=C(0x371e1b),iron=C(0x473638),rope=C(0xe7b367)
 const plank=()=>mulC(goldOak,r.range(.67,1.06))
 function stud(s,x,y,z,r=.072){
  s.cyl(r,.083,x,y,z,brass,{...metal,n:8,r:[HPI,0,0]})
 }
 function strut(x,y,X,Y,z,width,depth,col){
  s.box(width,Math.hypot(X-x,Y-y)+.06,depth,(x+X)/2,(y+Y)/2,z,col,{...timber,r:[0,0,-Math.atan2(X-x,Y-y)]})
 }
 // The chamfered board ends make a continuous hull with narrow pitch seams.
 function course(y,lo,hi,w,h,col){
  const k=Math.min((hi-lo)/4,w*.45)
  const ring=[[lo,-w*.58],[lo+k,-w],[hi-k,-w],[hi,-w*.58],[hi,w*.58],[hi-k,w],[lo+k,w],[lo,w*.58]]
  for(let i=0;i<8;i++){
   const [a,b]=ring[i],[c,d]=ring[(i+1)%8]
   const v=[a,y,b],u=[c,y,d],p=[c,y+h,d],q=[a,y+h,b]
   s.quad(v,q,p,u,col,L_WOOD,.88)
   s.tri([0.5*(lo+hi),y+h,0],p,q,col,L_WOOD,.89)
   s.tri([0.5*(lo+hi),y,0],v,u,wood,L_WOOD,.89)
  }
 }
 // Chassis and iron-bound spoked wheels
 const wheels=[]
 for(let i=-5;i<=5;i++)s.box(.538,.18,2.58,i*.55,1.19,0,plank(),timber)
 for(const k of [-1,1]){
  s.box(6.18,.37,.24,0,.982,k*1.16,wood,timber)
  s.box(6.23,.08,.27,0,1.13,k*1.16,bronze,metal)
  for(let i=-4;i<=4;i++)stud(s,i*.71,.969,k*1.29)
  s.cyl(.157,3.31,2.04*k,.78,0,bronze,{...metal,r:[HPI,0,0]})
  for(const j of [-1,1]){
   const wheel=new Soup()
   for(let i=0;i<12;i++){
    const a=i*PI/6
    for(const [rad,h,d,col] of [[.721,.082,.39,iron],[.623,.139,.369,oak],[.553,.047,.37,brass]]){
     wheel.box(rad*.543,h,d,Math.sin(a)*rad,Math.cos(a)*rad,0,col,{r:[0,0,-a],l:L_WOOD})
    }
    if(i%2===0)stud(wheel,Math.sin(a)*.63,Math.cos(a)*.63,.18,.05)
    if(i<6)wheel.box(.073,1.16,.14,0,0,0,bronze,{...timber,r:[0,0,a]})
   }
   for(const [rad,len,col] of [[.237,.42,iron],[.168,.51,brass],[.098,.58,wood]])wheel.cyl(rad,len,0,0,0,col,{...metal,r:[HPI,0,0]})
   const m=solid(wheel);m.position.set(2.04*k,.783,j*1.42)
   rig.add(m);wheels.push(m)
  }
 }
 // Splayed timber legs with a double knee and bronze ankle shoes.
 for(const k of [-1,1])for(const side of [-1,1]){
  const u=k*1.55+(side===1?-.09:.16),z=side*.72,x=u+(k>0?.07:-.44),foot=u+.14*k
  strut(u,4.44,x,2.79,z,.66,.54,oak)
  strut(x,2.79,foot,1.43,z,.416,.46,goldOak)
  strut(x,2.79,foot,1.43,z+side*.232,.097,.048,wood)
  s.cyl(.356,.602,x,2.79,z,wood,{...timber,r:[HPI,0,0]})
  stud(s,x,2.79,z+side*.311,.142)
  s.box(.58,.17,.584,foot,1.72,z,iron,metal)
  s.box(.73,.32,.68,foot+.065,1.45,z,pitch,timber)
  s.box(.75,.08,.71,foot+.065,1.32,z,brass,metal)
 }
 const lower=solid(s)
 s.clear()
 const lift=.54
 for(let i=0;i<10;i++){
  const q=(i-4.5)/5,w=Math.sqrt(1-q*q*.79)
  course(3.09+i*.252,-1.77-.69*w,1.37+.86*w,.61+w*.56,.25,plank())
 }
 // Shoulder, neck and stepped timber mane
 for(let j=0;j<11;j++){
  const f=j/10,lo=.19+1.28*f,hi=2.47+.23*f-.15*Math.sin(PI*f)
  course(4.68+j*.267,lo,hi,.943-f*.39,.265,plank())
  if(j>2){
   s.box(.59,.34,.82-f*.36,lo-.19,4.86+j*.267,0,pitch,{...timber,r:[0,0,.48]})
   s.box(.15,.29,.89-f*.36,lo-.43,4.75+j*.267,0,wood,{...timber,r:[0,0,.48]})
  }
 }
 for(const [j,a,b,w] of [[0,3.25,3.85,.35],[1,2.68,4.12,.48],[2,1.93,4.23,.52],[3,1.75,4.19,.55],[4,1.58,3.95,.61],[5,1.51,3.61,.65],[6,1.56,3.34,.657],[7,1.77,3.09,.64],[8,1.91,2.79,.53]]){
  course(5.96+.223*j,a,b,w,.221,plank())
 }
 for(const k of [-1,1]){
  const z=k*.44
  s.cone(.257,.961,2.04,8.044,z,goldOak,{...timber,n:4,r:[.23*k,0,.26]})
  s.cone(.155,.78,2.12,8.041,z+.061*k,leather,{n:4,r:[.23*k,0,.26]})
  strut(1.81,7.53,3.76,6.3,k*.644,.15,.078,pitch)
  strut(3.46,6.15,3.81,6.98,k*.595,.167,.078,leather)
  strut(2.16,6.59,2.89,7.56,k*.679,.126,.096,bronze)
  s.cyl(.272,.095,2.58,7.288,k*.704,pitch,{n:10,r:[HPI,0,0]})
  s.cyl(.177,.11,2.58,7.288,k*.748,brass,{n:10,r:[HPI,0,0],emis:.54})
  s.ico(.099,2.614,7.31,k*.81,bone,{emis:1.45})
  s.ico(.115,3.98,6.569,k*.54,dark,{sc:[1.2,.86,.5]})
  strut(3.56,6.25,4.046,6.314,k*.53,.057,.07,pitch)
  stud(s,3.39,6.421,k*.694,.122)
  let prev=[3.39,6.42,k*.69]
  for(let j=1;j<=10;j++){
   const f=j/10,next=[3.39-f*1.96,6.42-1.59*f-.68*Math.sin(f*PI),k*(.69+f*.58)]
   beam(s,prev,next,.037,rope);prev=next
  }
  // Riveted girdles and cross bracing
  for(const side of [-1,1]){
   const x=side*1.37-.09
   strut(x,3.3,x,5.47,k*1.173,.196,.124,iron)
   for(const y of [3.46,4.1,4.72,5.29])stud(s,x,y,k*1.25)
   strut(x,3.53,x+side*.56,5.06,k*1.126,.119,.116,wood)
   s.box(.185,.115,2.15,x,5.601,0,iron,metal)
  }
  for(let i=-2;i<=2;i++)s.box(.29,.132,.149,i*.421-.1,5.17,k*1.112,pitch)
 }
 // Carved tail
 for(let i=-1;i<=1;i++){
  const z=i*.23
  strut(-2,5.06,-2.97,4.57,z,.38,.231,wood)
  strut(-2.97,4.57,-3.16+i*.141,3.12,z,.35,.244,pitch)
  strut(-3.16+i*.141,3.12,-3.61+i*.119,2.58+.152*i,z,.29,.223,wood)
 }
 const hatch=new Soup(),ladder=new Soup()
 s.box(1.46,1.33,.12,-.09,4.185,1.196,pitch,timber)
 for(let j=-3;j<=3;j++)hatch.box(.213,1.42,.078,j*.218,-.71,0,oak,timber)
 for(const k of [-1,1]){
  hatch.box(.106,1.48,.095,k*.721,-.71,.039,bronze,metal)
  ladder.cyl(.043,4.01,k*.51,-2.005,0,rope)
 }
 banner(hatch,0,-.022,.085,1.28,1.54,red)
 for(let i=0;i<12;i++)ladder.box(1.24,.076,.112,0,-.17-i*.346,0,goldOak,timber)
 const lid=solid(hatch),steps=solid(ladder)
 lid.position.set(-.09,4.91,1.271);steps.position.set(-.09,3.48,1.357)
 steps.rotation.x=-.31
 const body=solid(s)
 body.position.y=lift;lid.position.y+=lift;steps.position.y+=lift
 rig.add(lower,body,lid,steps)
 rig.rotation.y=PI/4-.109
 return {rig,wheels,lid,steps}
}
