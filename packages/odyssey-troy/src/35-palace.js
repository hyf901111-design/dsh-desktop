// Priam's palace. The marble stair, the guard positions and the point
// where a surviving attacker strikes are in the same street coordinates.
const palaceSteps={start:21.84,run:.39,rise:.174,count:6}
function stairHeight(x,z){
 const {start,run,rise,count}=palaceSteps
 return clamp(((x+z)*Math.SQRT1_2-start)/run+.5,0,count)*rise
}
function buildPalace(map,flame){
 const s=new Soup(),marble=C(0xf7dfb6),lapis=C(0x214d84),vermilion=C(0xac3b24)
 const {start,run,rise,count}=palaceSteps,deck=count*rise
 const gilt={...metal,emis:.164}
 // A continuous blue processional runner over the broad marble steps.
 for(let i=0;i<count;i++){
  const v=start+run*(i+.5),h=rise*(i+1)
  s.box(5.78-i*.158,h,run+.006,0,h/2,v,marble,masonry)
  s.box(5.83-i*.158,.046,run+.039,0,h-.022,v,stone,masonry)
  s.box(2.12,rise+.022,run+.022,0,h-rise/2+.013,v,lapis,{l:L_CLOTH})
  for(const side of [-1,1])s.box(.089,rise+.024,run+.026,side*.945,h-rise/2+.018,v,brass,gilt)
 }
 s.box(10.89,deck,6.96,0,deck/2,27.63,stone,masonry)
 s.box(11.13,.174,6.98,0,deck-.058,27.64,marble,masonry)
 s.box(2.13,.041,2.97,0,deck+.042,25.65,lapis,{l:L_CLOTH})
 // Permanent archers on twin terraces flank the stair. Both keep
 // answering the horn even if the player has sold every arrow tower.
 map.wallGuard=map.district.wall.map(([u,v])=>{
  const h=2.04,k=Math.sign(u)
  s.box(2.46,h,2.48,u,h/2,v,stone,masonry)
  for(const y of [.26,1.66,1.95])s.box(2.55,.18,2.58,u,y,v,y===1.66?lapis:marble,masonry)
  for(const j of [-1,1]){
   s.box(.287,.49,.279,u+j*.977,h+.24,v-.95,marble,masonry)
   s.ico(.191,u+j*.977,h+.58,v-.95,brass,gilt)
  }
  s.cyl(.059,3.95,u+k*.982,h+1.91,v+.89,wood,timber)
  s.cone(.154,.372,u+k*.982,h+4.06,v+.89,brass,gilt)
  banner(s,u+k*1.66,h+3.71,v+.89,1.36,1.16,trojan)
  return placeActor(extra({ally:true,archer:true,size:1.02}),u,v,PI-k*.51,h+.021)
 })
 // Recessed ceremonial doors, two narrow wings and a high central hall.
 const z=28.14,roof=4.36
 s.box(9.79,2.78,2.32,0,deck+1.36,z,stone,masonry)
 for(const sign of [-1,1]){
  const v=z+1.22*sign
  s.box(2.96,2.68,.137,0,deck+1.344,v,leather,timber)
  s.box(3.51,.23,.304,0,deck+2.695,v,brass,metal)
  for(const k of [-1,1]){
   s.box(1.276,2.48,.144,k*.656,deck+1.27,v+.04*sign,wood,timber)
   for(let j=0;j<3;j++)s.box(1.246,.081,.18,k*.654,deck+.35+j*.935,v+.067*sign,bronze,metal)
   s.ico(.147,k*.291,deck+1.262,v+.17*sign,brass,gilt)
   s.box(.183,2.63,.278,k*1.481,deck+1.336,v,brass,gilt)
  }
  for(let i=-3.5;i<4;i++){
   const u=i*1.368
   column(s,u,deck,z+2.171*sign,.253,2.84)
   for(const y of [1.42,3.77])s.cyl(.324,.107,u,y,z+2.171*sign,brass,{n:12,...gilt})
  }
  for(const k of [-1,1])banner(s,3.413*k,3.92,z+2.551*sign,1.036,2.48,trojan)
 }
 // Continuous entablature, dentils, polychrome pediment and gilt sun.
 s.box(10.88,.42,5.32,0,roof-.194,z,marble,masonry)
 s.box(11.04,.235,5.46,0,roof+.021,z,lapis)
 s.box(11.24,.135,5.6,0,roof+.204,z,brass,gilt)
 for(const k of [-1,1]){
  for(let j=-13;j<=13;j++)s.box(.168,.178,.107,j*.402,roof+.013,z+k*2.736,j%2?stone:brass,gilt)
  const v=z+k*2.746
  s.tri([-5.49*k,roof+.232,v],[5.49*k,roof+.232,v],[0,roof+1.98,v],marble,L_MASON,.86)
  s.tri([-4.441*k,roof+.293,v+.015*k],[4.441*k,roof+.293,v+.015*k],[0,roof+1.74,v+.015*k],lapis,L_MASON,.86)
  for(let i=0;i<12;i++){
   const a=i*PI/6
   s.box(.082,.25,.107,.478*Math.sin(a),roof+.894+.478*Math.cos(a),v+.105*k,brass,{r:[0,0,-a],...gilt})
  }
  s.cyl(.337,.209,0,roof+.894,v+.11*k,brass,{r:[HPI,0,0],n:16,...gilt})
  for(const a of [-1,1])s.box(5.79,.172,.216,a*2.731,roof+1.116,v+.041*k,marble,{r:[0,0,-a*.304],l:L_MASON})
 }
 for(const k of [-1,1]){
  s.box(5.93,.156,5.95,2.822*k,roof+1.16,z,vermilion,{r:[0,0,-k*.303],l:L_SLATE})
  for(let j=-8;j<=8;j++)s.box(5.95,.08,.093,2.824*k,roof+1.281,z+j*.357,C(0xc86234),{r:[0,0,-k*.303],l:L_SLATE})
  for(const sign of [-1,1]){
   s.cyl(.143,.43,5.55*k,roof+.57,z+sign*2.82,brass,gilt)
   s.ico(.196,5.55*k,roof+.871,z+sign*2.82,brass,gilt)
  }
 }
 s.box(.266,.23,6.18,0,roof+2.116,z,brass,gilt)
 // The royal fire burns on a bronze tripod on the landing. It gutters
 // when a blow lands. The hot point is well behind the last moving rank.
 s.cyl(.727,.21,0,deck+.11,25.26,stone,{n:12,l:L_MASON})
 s.cyl(.556,.82,0,deck+.72,25.26,bronze,{rt:.72,...metal})
 s.cyl(.48,.471,0,deck+1.35,25.26,brass,{n:12,rt:1.58,...metal})
 map.beacon=flame(0,25.26,deck+1.593,.595)
 map.beacon.smoke=.53
 map.keep=solid(s)
 map.keep.rotation.y=PI/4
 map.group.add(map.keep)
}
