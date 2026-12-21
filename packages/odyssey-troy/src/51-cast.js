const cast={}
function sculpt() {
 function piece(name,fn) {cast[name]=new PartBatch(fn,130)}
 const iron=C(0x707b8a),skin=C(0xb87849)
 piece('foot',s=>{
  s.cyl(.106,.42,0,-.2,0,leather,{rt:1.3})
  s.cyl(.13,.21,0,-.28,0,bronze,metal)
  s.box(.221,.145,.36,0,-.443,.065,dark)
 })
 piece('arm',s=>{
  s.cyl(.108,.5,0,-.24,0,skin)
  s.cyl(.152,.14,0,-.09,0,brass,metal)
  s.ico(.13,0,-.52,0,bronze)
 })
 for(const [name,col,trim] of [['hero',trojan,C(0xaeddef)],['sentry',red,brass],['bronze',C(0x9f151c),bronze],['scout',C(0xf35321),iron]]){
  piece(name,s=>{
   s.cyl(.31,.54,0,.27,0,col,{n:7,rt:1.21,l:L_CLOTH})
   s.cyl(.37,.25,0,-.05,0,col,{n:10,rt:.76,l:L_CLOTH})
   s.cyl(.35,.085,0,.062,0,trim,metal)
   s.box(.148,.149,.06,0,.38,.345,trim,{r:[0,0,PI/4],...metal})
   s.box(.61,.8,.09,0,.141,-.35,col,{r:[.34,0,0],l:L_CLOTH})
  })
  piece(name+'Head',s=>{
   s.ico(.271,0,.07,0,dark,{sc:[1,1.19,1]})
   s.sph(.31,0,.192,0,trim,{sc:[1,.72,1]})
   s.cyl(.324,.064,0,.13,0,trim,{...metal})
   for(const k of [-1,1]){
    s.box(.099,.32,.29,k*.23,0,.108,trim,{r:[0,-k*.32,0]})
    s.box(.093,.056,.058,k*.104,.065,.25,name==='hero'?blue:bone,{emis:.91})
   }
   s.box(.062,.261,.071,0,.031,.285,trim)
   for(let j=0;j<9;j++){
    const a=j*.295-.9
    s.box(.11,.215,.16,0,.17+.355*Math.cos(a),-.365*Math.sin(a),name==='hero'?trojan:col,{r:[-a,0,0],l:L_CLOTH})
   }
  })
 }
 piece('captain',s=>{
  s.ico(.281,0,0,0,skin,{sc:[1,1.17,1]})
  s.ico(.289,0,.155,-.037,leather)
  s.ico(.21,0,-.145,.14,leather,{sc:[1,1.18,.8]})
  s.cyl(.306,.063,0,.133,0,brass,metal)
  for(const k of [-1,1])s.box(.061,.035,.053,k*.12,.035,.251,dark)
 })
 // The commander wears a lion shield, gilt cuirass and transverse crimson crest.
 piece('king',s=>{
  s.cyl(.39,.59,0,.273,0,brass,{...metal,n:9,rt:1.21})
  s.cyl(.44,.24,0,-.064,0,red,{rt:.86,l:L_CLOTH})
  s.cyl(.42,.105,0,.07,0,leather,timber)
  s.box(.94,1.33,.1,0,.01,-.47,C(0xb01618),{l:L_CLOTH,r:[.34,0,0]})
  for(const k of [-1,1]){
   s.ico(.21,k*.384,.501,0,brass,{sc:[1.14,.82,1]})
   s.box(.073,1.33,.112,k*.431,.01,-.47,brass,{r:[.34,0,0]})
  }
  s.ico(.132,0,.33,.403,red)
 })
 piece('crown',s=>{
  s.ico(.31,0,.03,0,skin,{sc:[1,1.16,1]})
  s.ico(.238,0,-.128,.16,leather,{sc:[1,1.32,.89]})
  s.sph(.361,0,.208,-.04,brass,{...metal,sc:[1,.76,1]})
  s.cyl(.39,.108,0,.189,0,brass,{...metal,emis:.17})
  for(const k of [-1,1]){
   s.box(.105,.38,.241,k*.268,0,.122,brass,metal)
   s.box(.092,.048,.056,k*.13,.052,.286,bone,{emis:.46})
  }
  for(let j=-6;j<=6;j++){
   const a=j*.194
   s.box(.127,.334,.154,.539*Math.sin(a),.213+.537*Math.cos(a),-.073,j%2?red:C(0xef4716),{r:[0,0,-a],l:L_CLOTH})
   s.box(.088,.12,.176,.375*Math.sin(a),.213+.376*Math.cos(a),-.073,brass,{r:[0,0,-a]})
  }
  s.box(.071,.256,.067,0,.047,.331,brass)
 })
 piece('lion',s=>{
  for(const [r,z,col] of [[.56,0,brass],[.48,.065,red],[.359,.111,bronze]])s.cyl(r,.094,0,0,z,col,{...metal,n:14,r:[HPI,0,0]})
  s.ico(.236,0,0,.196,brass,{sc:[1,1.21,.79]})
  for(const k of [-1,1]){
   s.ico(.082,.178*k,.162,.251,brass)
   s.ico(.041,.089*k,.043,.376,dark)
  }
  s.ico(.087,0,-.098,.392,bronze)
 })
 piece('blade',s=>{
  s.cyl(.039,.52,0,-.09,0,leather)
  s.box(.51,.084,.109,0,.139,0,brass)
  s.box(.13,1.15,.088,0,.748,0,bone,{...metal,emis:.27})
  s.cone(.081,.28,0,1.46,0,bone,{n:4,emis:.27})
 })
 for(const [j,col] of [bone,C(0x788d69),C(0xb18766)].entries())piece('villager'+j,s=>{
  s.cyl(.384,.86,0,.111,0,col,{rt:.78,l:L_CLOTH})
  s.cyl(.35,.064,0,.139,0,leather)
  s.ico(.272,0,.77,0,skin)
  s.ico(.302,0,.87,-.064,j===1?stone:leather,{sc:[1,.81,.96]})
  s.box(.35,.41,.32,0,.359,-.364,wood,timber)
 })
 piece('bow',s=>{
  for(const k of [-1,1]){
   beam(s,[0,0,.34],[0,k*.64,.09],.048,brass)
   beam(s,[0,0,0],[0,k*.64,.09],.013,stone)
  }
 })
 for(const ally of [true,false])piece(ally?'shield':'buckler',s=>{
  for(const [r,z,col] of [[.41,0,brass],[.354,.06,ally?trojan:red],[.089,.115,bronze]])s.cyl(r,.08,0,0,z,col,{r:[HPI,0,0],n:12,...metal})
  if(!ally)for(const k of [-1,1])s.box(.041,.37,.038,.096*k,0,.11,bone,{r:[0,0,k*.52]})
 })
 piece('arrow',s=>{
  s.cyl(.032,.92,0,-.45,0,brass,{emis:.45})
  s.cone(.085,.23,0,.075,0,bone,{emis:.93,n:4})
  s.box(.117,.29,.048,0,-.84,0,trojan)
 })
 piece('spear',s=>{
  s.cyl(.036,2.09,0,.43,0,wood,timber)
  s.cone(.099,.397,0,1.6,0,brass,metal)
 })
 piece('club',s=>{
  s.cyl(.07,1.34,0,.42,0,wood,timber)
  s.rock(.325,0,1,0,basalt,{sq:1.28})
  s.cyl(.32,.07,0,1.06,0,bronze,metal)
 })
 piece('torch',s=>{
  s.cyl(.058,1.36,0,.23,0,wood,timber)
  s.cyl(.146,.28,0,.88,0,bronze,{rt:1.42})
  s.ico(.18,0,1.18,0,C(0xff8d26),{sc:[1,1.85,1],emis:3})
  s.cone(.127,.59,.03,1.52,0,brass,{emis:2.4,r:[0,0,-.13]})
 })
}
function animateArrow(b){
 const [dx,dy,dz]=b.dir
 const mat=xf(_M[0],null,b.pos[0],b.pos[1],b.pos[2],0,Math.atan2(dx,dz),0)
 cast.arrow.put(xf(_M[1],mat,0,0,0,Math.atan2(Math.hypot(dx,dz),dy),0,0))
}
function animateActor(e){
 const type=e.type, name=e.king?'king':e.ally?'hero':['sentry','bronze','scout','bronze','sentry'][type]
 const size=e.size*(e.death?sat(1-e.death*2):1),phase=e.walk,bob=Math.abs(Math.sin(phase))*.067
 const root=xf(_M[0],null,e.x,e.y+(.67+bob-.42*(e.fallen||0))*size,e.z,0,e.dir,e.fallen?1.53*e.fallen:e.death?e.death*3:0,size,size,size)
 function put(what,x=0,y=0,z=0,rx=0,ry=0,rz=0,sx=1,sy=1,sz=1){
  cast[what].put(xf(_M[1],root,x,y,z,rx,ry,rz,sx,sy,sz),e.flash||0,e.tint)
 }
 for(const k of [-1,1]){
  const swing=Math.sin(phase)*k*(e.rest?.02:.66)
  put('foot',.153*k,-.127,0,swing)
  put('arm',k*.342,.46,0,e.push?-1.48:-swing*.4-.43-e.strike*.94,0,k*.22)
 }
 if(e.civil){
  put('villager'+e.cloth)
  return
 }
 put(name)
 if(e.push){put(name+'Head',0,.717,0);return}
 if(e.king){
  put('crown',0,.843,0,0,Math.sin(phase*.24)*.14)
  put('lion',-.494,.116,.399,0,-.32)
  put('blade',.558,.151,.366,1.21-e.strike*1.49,0,-.24)
  return
 }
 if(e.raider){put('sentryHead',0,.71,0);put('blade',.43,.19,.29,.12+e.strike*1.58);return}
 put(e.captain?'captain':name+'Head',0,.718,0,0,Math.sin(phase*.4)*.1)
 if(e.unlatching){put('bow',0,.17,-.58,.25,0,-.71);return}
 if(e.captain||e.archer){put('bow',-.33,.39,.52,-.21);return}
 if(type!==3&&type!==2)put(e.ally?'shield':'buckler',-.43,.16,.29,0,-.48)
 put(type===3?'club':type===4?'torch':'spear',.46,.144,.31,.42+e.strike*.98,.06,-.19)
}
function towerMesh(kind,lvl) {
 const t=new Soup(), col=trojan
 for(let j=0;j<3;j++)t.cyl(1.12-j*.092,.18,0,.092+j*.18,0,j===1?bronze:stone,{n:10,...masonry})
 const base=.5+lvl*.4
 if(lvl>0)t.cyl(.873,base-.43,0,(.43+base)*.5,0,stone,masonry)
 for(let i=0;i<lvl;i++)t.cyl(.901,.102,0,.591+i*.38,0,brass,metal)
 if(kind===2){
  t.cyl(.72,2.36,0,base+1.15,0,stone,{n:4,rt:.45,l:L_MASON})
  for(let j=0;j<4;j++){
   const a=j*HPI
   beam(t,[Math.sin(a)*.692,base,Math.cos(a)*.692],[Math.sin(a)*.26,base+2.7,Math.cos(a)*.26],.081,bronze)
  }
  t.cyl(.55,.14,0,base+2.22,0,brass,metal)
  for(const k of [-1,1])t.cone(.396,.63,0,base+3+k*.31,0,blue,{n:5,r:[k<0?PI:0,0,0],emis:.8})
 }else if(kind===3){
  t.merge(temple(.45,trojan),{p:[0,base,0],ry:PI/4})
  beam(t,[0,base+2,0],[0,base+3.23,0],.044,wood)
  banner(t,.31,base+3.13,.02,.7,.81,trojan,.05)
 }else{
  const h=kind===0?1.97:.98
  t.cyl(.665,h,0,base+h/2,0,basalt,{n:9,l:L_MASON})
  for(let j=0;j<6;j++){
   const a=j*PI/3
   column(t,.69*Math.sin(a),base,.69*Math.cos(a),.125,h)
  }
  t.cyl(1.044,.199,0,base+h+.12,0,bone,{n:12,l:L_MASON})
  t.cyl(1.052,.072,0,base+h+.214,0,brass,{n:12,...metal})
  banner(t,.511,base+h+.08,.85,.61,h*.82,col,.5)
  if(!kind){
   for(let j=0;j<10;j++)t.cyl(.117,.35,.94*Math.sin(j*PI/5),base+h+.38,.94*Math.cos(j*PI/5),stone,masonry)
   t.cyl(.258,.71,0,base+h+.55,0,trojan,{rt:.74})
   t.ico(.24,0,base+h+1,0,brass)
   t.box(.081,.19,.41,0,base+h+1.222,0,trojan)
   beam(t,[.068,base+h+.78,.084],[-.53,base+h+.8,.19],.094,brass)
   for(const k of [-1,1])beam(t,[-.55,base+h+.81,.207],[-.352,base+h+.81+k*.48,.207],.038,bronze)
  }else{
   for(let k of [-1,1]){
    t.cyl(.421,.123,k*.47,base+h+.58,0,bronze,{r:[0,0,HPI],l:L_WOOD})
    beam(t,[k*.39,base+h+.27,.48],[k*.39,base+h+1.2,0],.101,wood)
   }
   t.box(.25,.26,2,0,base+h+1,0,wood,{r:[.52,0,0]})
   t.ico(.41,0,base+h+1.52,-.84,basalt)
  }
 }
 return solid(t)
}
function changeTower(p,kind,level=0,instant=false) {
 if(p.mesh){G.group.remove(p.mesh);p.mesh.geometry.dispose();removeFlame(p.flame)}
 if(p.light)p.light.alive=false
 Object.assign(p,{kind,level,mesh:null,guards:[],targets:[],cool:.35,growth:instant?1:0})
 if(kind<0)return
 p.mesh=towerMesh(kind,level); p.mesh.position.set(p.x,.27,p.z);G.group.add(p.mesh)
 const y=.74+level*.4+[2.59,1.68,3.24,1.38][kind]
 const cold=kind===2
 p.light=LT.emitters[p.id]={x:p.x,y,z:p.z+.6,alive:true,on:1,spot:!cold,seed:p.id+1,range:10,I:cold?31:45,r:cold?.11:1,g:cold?.5:.32,b:cold?1:.055}
 p.flame=addFlame({x:p.x+.45,y:y-.1,z:p.z+.47,size:cold?.35:.52,glow:1,embers:.45,r:cold?.18:1,g:cold?.59:1,b:cold?2:1})
 if(kind===3)for(let j=0;j<=level+1;j++)p.guards.push({ally:true,type:-1,walk:j,size:.96,strike:0,dir:0,y:.08,...G.route.pos(p.s+j*.72-.45,j%2?.52:-.52)})
 if(!instant){fxDust(p.x,.28,p.z,16,1.8);sfx('build')}
}
