// Small lots follow the road, larger residential blocks climb the hill.
// Neighbours share a building line and a courtyard, not a single prefab.
function* buildWards(s,r,map,{cypress,stall,fountain,lamp}){
 const outskirts=new Soup()
 const plaster=[0xdcc7a5,0xe3bf87,0xeed2a1,0xcb976e,0xcfa88d,0xbfb3a4].map(x=>C(x))
 const tile=[0xb8532e,0x9b3f2b,0x8b4535,0xaf5934,0xbe7142,0x864338].map(x=>C(x))
 const shutters=[0x2d4f50,0x464942,0x694330,0x363d52].map(x=>C(x))
 const olive=C(0x607042),shade=C(0x274441),teal=C(0x36767b),torch=C(0xffae41)
 // The paving and the feet of buildings use the same local (u,v) grid.
 const samples=map.roads.flatMap(road=>{
  const pts=[]
  for(let d=0;d<=road.L+.19;d+=.19){
   const p=road.pos(d)
   pts.push([(p.x-p.z)*Math.SQRT1_2,(p.z+p.x)*Math.SQRT1_2])
  }
  return pts
 })
 // Smaller, weathered paving runs from the sheltered doorsteps down to
 // the main streets. It sits below the lighter stones used by the army.
 const walk=C(0xafa18a)
 function sideStreet(x,z,span,angle){
  const w=new Soup()
  w.box(1.64,.021,span,0,.006,0,walk,{l:L_COBBLE})
  for(const k of [-1,1])w.box(.072,.026,span,.71*k,.011,0,stone,{l:L_MASON})
  s.merge(w,{p:[x,angle?.008:0,z],ry:angle})
 }
 for(const [x,z,h] of [[-17.21,11.24,24],[-12.57,20.5,9],[-6.29,12.6,26],[6.36,14.4,30],[11.81,17.3,16],[18.51,7.25,16]])
  sideStreet(x,z,h,0)
 for(const [x,z,l] of [[-19.55,2.62,8.2],[-12,6.39,12],[-12,13.17,12],[.5,19.78,28],[11.81,4.65,16.24],[12.86,11.35,14.41],[-9.5,22.11,46]])
  sideStreet(x,z,l,HPI)
 const parcels=map.parcels=[]
 function reserve(u,v,w,d,type){
  const a=w/2,b=d/2
  if(u+a>Math.min(portEdge(v-b),portEdge(v+b))-.62||v-b<-.83)return false
  if(parcels.some(p=>Math.abs(p.u-u)<a+p.w/2+.13&&Math.abs(p.v-v)<b+p.d/2+.13))return false
  const dist=(x,z)=>Math.max(0,Math.abs(x-u)-a)**2+Math.max(0,Math.abs(z-v)-b)**2
  if(map.district.pads.some(([x,z])=>dist(x,z)<1.55**2)||
    samples.some(([x,z])=>dist(x,z)<1.33**2)||
    dist(0,.32)<2.62**2||dist(0,17.86)<2.29**2||
    (v+b>22.12&&Math.abs(u)-a<5.83))return false
  // On the uphill side of a pad, the foundation must stay in view
  // under the eaves when seen along the default orthographic ray.
  const run=(type==='house'?3.4:1.8)/Math.tan(CAM.elev)
  const yaw=CAM.yaw-PI/4
  for(const [x,z] of map.district.pads)
   for(let q=.51;q<=run;q+=.35)if(dist(x+q*Math.sin(yaw),z+q*Math.cos(yaw))<.62**2)return false
  parcels.push({u,v,w,d,type})
  return true
 }
 function house(u,v,w,d,h,y=0,side=0,near=false){
  const t=new Soup(),walls=r.pick(plaster),roof=r.pick(tile),trim=r.pick(shutters)
  const count=w>2.59?3:2,stories=h>2.67?2:1
  t.box(w+.09,.29,d+.13,0,.15,0,basalt,masonry)
  t.box(w,h-.21,d,0,h*.5+.14,0,walls,masonry)
  t.box(w+.075,.111,d+.12,0,h-.09,0,wood,timber)
  for(let row=0;row<stories;row++){
   const floor=row*h/stories
   if(row)t.box(w+.1,.089,d+.092,0,floor,0,stone,masonry)
   for(let j=0;j<count;j++){
    const x=((j+.5)/count-.5)*w,y=floor+h/stories*.57,z=d*.5
    if(!row&&j===Math.floor(count/2)){
     t.box(.51,1.08,.122,x,.55,z,wood,timber)
     t.box(.63,.096,.176,x,1.09,z,stone,masonry)
     t.box(.72,.134,.29,x,.077,z+.11,stone,masonry)
    }else{
     t.box(.402,.512,.102,x,y,z,trim,timber)
     t.box(.24,.423,.114,x,y,z,r()<.39?torch:dark,{emis:r()<.48?.63:.12})
     t.box(.49,.077,.174,x,y-.281,z,stone)
    }
   }
   for(const sign of [-1,1]){
    t.box(.094,.57,.32,sign*w/2,floor+h/stories*.55,.06,trim)
    if(r()<.4)t.box(.102,.437,.22,sign*w/2,floor+h/stories*.55,.06,torch,{emis:.77})
   }
  }
  if(r()<.18){
   t.box(w+.25,.23,d+.2,0,h+.093,0,stone,masonry)
   for(const k of [-1,1]){
    t.box(w,.18,.135,0,h+.272,k*d*.5,walls,masonry)
    t.box(.14,.18,d,k*w*.5,h+.272,0,walls,masonry)
    t.cyl(.13,.21,.24*k,h+.36,-.18,roof,{n:6,rt:.72})
   }
  }else{
   const rise=Math.min(.85,w*.256),pitch=Math.atan2(rise,w/2),span=Math.hypot(rise,w/2)+.195
   for(const k of [-1,1]){
    t.box(span,.147,d+.26,k*w*.25,h+rise*.49,0,roof,{r:[0,0,-k*pitch],l:L_SLATE})
    for(let j=-2;j<=2;j++)
     t.box(span,.049,.062,k*w*.25,h+rise*.49+.092,j*d*.235,mulC(roof,1.19),{r:[0,0,-k*pitch],l:L_SLATE})
    t.tri([-w*.5*k,h,d*.5*k],[w*.5*k,h,d*.5*k],[0,h+rise,d*.5*k],walls,L_MASON,.86)
   }
   t.box(.143,.158,d+.37,0,h+rise+.068,0,mulC(roof,1.3),{l:L_SLATE})
  }
  if(r()<.58)t.box(.288,.81,.35,-w*.27,h+.424,-d*.22,walls,masonry)
  if(stories===2&&r()<.46){
   t.box(w*.81,.115,.377,0,h*.5,d*.5+.084,wood,timber)
   t.box(w*.81,.059,.061,0,h*.5+.37,d*.5+.247,wood,timber)
   for(let i=-3;i<=3;i++)t.box(.044,.37,.059,i*w*.129,h*.5+.187,d*.5+.247,bronze)
  }else if(near&&r()>.41){
   const linen=r.pick([red,teal,bronze])
   for(let j=-3;j<=3;j++)t.box(w*.112,.071,.48,j*w*.112,1.26,d*.5+.15,j%2?linen:bone,{r:[.215,0,0],l:L_CLOTH})
  }
  const clearOfParade=v<-1||Math.abs(u)>10.08&&v<4.47||Math.abs(u)>12.2&&v>8.41&&v<15.3
  const street=clearOfParade?outskirts:s
  street.merge(t,{p:[u,y,v],ry:PI+side})
 }
 function fig(u,v,h=1.8,y=0){
  s.cyl(.103,h*.78,u,y+h*.39,v,wood,timber)
  for(let j=0;j<6;j++){
   const a=j*2.4,ring=j?.32:0
   s.ico(r.range(.3,.54),u+ring*Math.sin(a),y+h*.83+.16*(j%3),v+ring*Math.cos(a),j%2?olive:shade,{d:0})
  }
 }
 function terrace(u,v,w,d,y){
  s.box(w,y+.06,d,u,y*.5-.024,v,basalt,masonry)
  s.box(w+.11,.115,d+.105,u,y-.048,v,stone,masonry)
 }
 function roundTower(u,v,y){
  s.cyl(1.55,4.1,u,y+2.05,v,C(0xc2a17a),{...masonry,n:16,rt:.85})
  for(let j=0;j<14;j++){
   const a=TAU*j/14,x=Math.sin(a),z=Math.cos(a)
   s.box(.169,.76,.126,u+1.377*x,y+3,v+1.377*z,dark,{r:[0,a,0]})
   s.box(.41,.52,.379,u+1.42*x,y+4.44,v+1.42*z,stone,{r:[0,a,0],l:L_MASON})
  }
  for(const h of [3.78,4.11])s.cyl(1.63,.205,u,y+h,v,stone,{n:16,l:L_MASON})
  s.cyl(.069,2.73,u,y+5.35,v,wood)
  banner(s,u+.76,y+6.52,v,1.54,.89,trojan)
 }
 // Terraced acropolis. Side stairs lead down into a lane behind the houses.
 terrace(-23.58,6.11,7.4,7.12,1.37)
 s.merge(temple(1.02,C(0x9a412b)),{p:[-23.73,1.39,6.28],ry:-.44})
 for(let i=0;i<6;i++)terrace(-19.71+i*.248,6.3,.268,2.26,(6-i)*.205)
 for(const z of [3.62,8.87])for(let i=0;i<2;i++)cypress(-19.39+i*.71,z,2.89-i*.41)
 roundTower(-21.82,15.07,.04)
 lamp(-20.8,6.41,3.18,43)
 for(let j=0;j<6;j++){
  const left=-19.75-j*3.47
  for(const z of [-1.04,1.28,10.98,18.36,21.19,24.31]){
   if(j===0&&z===10.98)continue
   house(left+r.range(-.2,.22),z,r.range(2.27,3.09),1.77,r.range(1.78,3.81),0,.052)
  }
  if(j>2)for(const z of [4.15,7.16,13.71,16.11])house(left,z,2.76,1.86,r.range(2.33,3.81))
  yield
 }
 for(const sign of [-1,1]){
  for(const a of [12.58,17.48])house(a*sign,-2.23,2.47,1.89,r.range(2.11,2.92))
  fig(15.55*sign,-2.21,1.46)
  lamp(12.63*sign,-.84,2.26,31)
 }
 // Water sellers, a shaded colonnade and stacked rooflines frame the
 // citadel. The near blocks do not rise across the line of fire.
 for(const side of [-1,1]){
  const x=side*9.34,z=23.96
  terrace(x,z,6.52,2.38,.34)
  s.box(6.14,1.86,.34,x,1.24,z+.29,stone,masonry)
  for(let j=-3;j<=3;j++)column(s,x+j*.91,.34,z-.73,.119,1.74)
  s.box(6.72,.28,2.17,x,2.31,z,C(0xb45532),{l:L_SLATE})
  s.box(6.68,.152,2.35,x,2.11,z,bone,masonry)
  for(const k of [-1,1])cypress(x+k*3.62,z-.32,r.range(2.32,3.31))
  for(let row=0;row<4;row++)for(let i=0;i<6;i++){
   const u=side*(5.55+i*2.98+(row%2)*1.22),v=26.73+row*3.06
   if(u+1.62>portEdge(v)||Math.abs(u)<7.14&&v<32)continue
   house(u,v,r.range(2.05,2.5),r.range(1.77,2.38),r.range(1.58,3.17),0,.11*side)
  }
  yield
 }
 for(let k=-1;k<=1;k++)house(2.84*k,33.08,2.61,2.19,2.62)
 // Within the battlefield, reserve complete lots before furnishing the
 // alleys. No roof, stall, fountain or pedestal intrudes on a tower site.
 for(const [sign,ward] of [[-1,map.district.west],[1,map.district.east]]){
  const market=ward===flanks[0],garden=ward===flanks[1]
  const plots=[]
  for(let z=2.27;z<21.22;z+=.61)for(let u=1.04;u<17.8;u+=.56)
   plots.push([u*sign,z,r.range(-.77,.77)+Math.abs(u-11)*.05])
  plots.sort((a,b)=>a[2]-b[2])
  let i=0
  for(const [w,d] of [[3.44,2.71],[2.74,2.33],[2.06,1.98]]){
   for(const [x,z] of plots){
    if(!reserve(x,z,w,d,'house'))continue
    const high=Math.abs(x)>14||z>19
    if(garden&&i===0){fountain(x,z);map.parcels.at(-1).type='spring'}
    else if(market&&w>2.5&&i%3===1){stall(x,z,sign);map.parcels.at(-1).type='market'}
    else house(x,z,w-.43,d-.48,r.range(1.45,high?2.8:2.05),0,r.range(-.04,.04),true)
    i++
   }
   yield
  }
  for(const [x,z] of plots){
   if(!reserve(x,z,1.31,1.27,'garden'))continue
   const k=r()
   if(k<.21||garden&&k<.53)fig(x,z,r.range(1.08,1.62))
   else if(k<.63)cypress(x,z,r.range(1.24,2.42))
   else if(k<.85){
    s.box(.95,.51,.83,x,.26,z,wood,timber)
    for(const j of [-1,1])s.box(.074,.565,.91,x+j*.29,.28,z,bronze,metal)
    s.cyl(.25,.45,x+.13,.77,z,r.pick(tile),{rt:.71,n:8})
   }else{
    s.cyl(.37,.88,x,.45,z,wood,timber)
    for(const h of [.18,.71])s.cyl(.387,.081,x,h,z,bronze)
   }
  }
  lamp(sign*11,7.45,2.41,31)
  yield
 }
 const wings=solid(outskirts)
 wings.rotation.y=PI/4
 map.group.add(wings)
}
