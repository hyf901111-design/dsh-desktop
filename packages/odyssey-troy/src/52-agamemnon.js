// Agamemnon faces +Z. Build a single suit for the gate, the chapter card
// and the battlefield. The curved plates share normals across each row,
// but not across raised rims, eye openings or the seams of the armour.
function sculptAgamemnon() {
 const steel=C(0x30363c),edge=C(0x565450),iron=C(0x1d2228),recess=C(0x090b11)
 const antique=C(0x946233),gold=C(0xdca558),brim=C(0x79522a)
 const cloak=C(0x171721),wool=C(0x303440),hair=C(0x10111a)
 const plate={l:L_PLAIN,rough:.29}, satin={l:L_PLAIN,rough:.4}, cloth={l:L_CLOTH,rough:.92}
 const gilt={l:L_PLAIN,rough:.32,emis:.037}
 const piece=(name,build,n=1)=>{cast[name]=new PartBatch(build,n)}
 function sheet(s,rows,color,style=plate,loop=false){
  const m=rows[0].length, n=rows.length
  // A broad, unbroken reflection across a polished plate. The cloth
  // retains the full density of the woven detail texture.
  const uv=style.l===L_CLOTH?1:.044
  const points=rows.map(row=>row.map(v=>new V(...v)))
  const normals=points.map((row,i)=>row.map((p,j)=>{
   const a=row[loop?(j+1)%m:Math.min(m-1,j+1)]
   const b=row[loop?(j+m-1)%m:Math.max(0,j-1)]
   const h=points[Math.min(i+1,n-1)][j],l=points[Math.max(i-1,0)][j]
   return new V().subVectors(a,b).cross(new V().subVectors(h,l)).normalize()
  }))
  function vertex(i,j){
   const p=points[i][j], v=normals[i][j], c=rows[i][j][3]||color
   s.v(p.x,p.y,p.z,v.x,v.y,v.z,...c,uv*j/(m-1),uv*i/(n-1),style.l,style.rough,0,style.emis||0)
  }
  for(let i=0;i<n-1;i++)for(let j=0;j<(loop?m:m-1);j++){
   const k=(j+1)%m
   vertex(i,j);vertex(i,k);vertex(i+1,k)
   vertex(i,j);vertex(i+1,k);vertex(i+1,j)
  }
 }
 // Stack elliptical profiles, from the waist up or the nape up.
 function shell(s,profiles,col,style=plate,count=22){
  sheet(s,profiles.map(([y,w,d,z=0,c])=>Array.from({length:count},(_,j)=>{
   const a=TAU*j/count
   return [w*Math.sin(a),y,z+d*Math.cos(a),c]
  })),col,style,true)
 }
 function piping(s,path,r,col,style=gilt){
  for(let i=1;i<path.length;i++)beam(s,path[i-1],path[i],r,col,{...style,n:5,jit:0})
 }
 // Each pair of cheek plates has a separate lower edge. Leaving a gap
 // between brow and cheek reveals the shadow inside the eye slit.
 function helm(s){
  s.sph(.262,0,.016,-.019,recess,{sc:[1,1.13,1.26],w:16,h:10})
  // Dark backing against the inside of the cheek guards and neck.
  shell(s,[[-.247,.205,.216,-.024],[-.136,.233,.279,-.035],[-.07,.263,.303,-.037],[.061,.259,.311,-.041]],recess,satin)
  s.sph(.166,0,-.221,-.206,hair,{...cloth,sc:[1.21,1.19,.94],w:13,h:8})
  const brow=[[0,.085,.355],[.046,.092,.35],[.106,.126,.329],[.167,.135,.289],
   [.22,.112,.233],[.255,.074,.169],[.28,.04,.087],[.294,.023,-.012],[.283,-.002,-.117],
   [.244,-.013,-.215],[.182,-.023,-.294],[.1,-.024,-.342],[0,-.022,-.36]]
  const cheek=[[.034,-.01,.34],[.063,-.014,.33],[.115,-.024,.31],[.166,-.019,.28],
   [.214,.006,.228],[.251,.057,.167],[.276,.048,.085],[.291,.034,-.012],[.278,.007,-.117],
   [.24,-.005,-.215],[.178,-.011,-.294],[.096,-.013,-.341],[0,-.011,-.357]]
  const jaw=[[.04,-.294,.417],[.077,-.29,.388],[.128,-.276,.342],[.168,-.259,.284],
   [.208,-.243,.219],[.224,-.218,.164],[.246,-.179,.088],[.248,-.126,-.012],[.243,-.094,-.12],
   [.222,-.099,-.207],[.18,-.105,-.284],[.095,-.11,-.329],[0,-.111,-.343]]
  const paired=path=>[...path.slice(1,-1).reverse().map(([x,y,z])=>[-x,y,z]),...path]
  const dome=[paired(brow)]
  for(const [y,r] of [[.174,.972],[.238,.885],[.297,.734],[.349,.526],[.38,.3],[.393,.083],[.395,.001]])
   dome.push(dome[0].map(([x,,z])=>[x*r,y,(z+.027)*r-.027]))
  sheet(s,dome,steel,plate,true)
  for(const sign of [-1,1]){
   const mirror=row=>row.map(([x,y,z])=>[sign*x,y,z])
   const side=row=>sign>0?row:mirror(row).reverse()
   const mid=jaw.map(([x,y,z],i)=>[(x+cheek[i][0])*.512,(y+cheek[i][1])*.5,(z+cheek[i][2])*.5])
   const start=s.P.length
   sheet(s,[side(jaw),side(mid),side(cheek)],iron)
   s._double(start)
   const rim=brow.slice(0,7).map(([x,y,z])=>[x*1.012,y,z+.003])
   const ridge=rim.map(([x,y,z])=>[x*1.018,y+.019,z+.014])
   const top=rim.map(([x,y,z])=>[x*.965,y+.059,z-.004])
   sheet(s,[side(rim),side(ridge)],antique,gilt)
   sheet(s,[side(ridge),side(top)],steel)
   piping(s,mirror(cheek.slice(0,6)),.008,brim)
   piping(s,mirror(jaw.slice(0,8)),.006,edge,plate)
   piping(s,mirror([cheek[0],mid[0],jaw[0]]),.008,edge)
   piping(s,mirror([cheek[5],[.19,-.079,.26],[.113,-.11,.329],[.039,-.13,.351]]),.009,edge,satin)
   s.sph(.026,sign*.125,.044,.26,C(0x623923),{sc:[1.65,.4,.85],r:[0,sign*.47,0],...satin})
  }
  // Fluted nasal, curved out over the central opening.
  const nose=[[-.112,.023,.438],[-.092,.028,.437],[.05,.032,.388],[.115,.046,.356],[.194,.009,.337]]
  sheet(s,nose.map(([y,w,z])=>[[-w,y,z-.02],[0,y,z+.009],[w,y,z-.02]]),steel)
  for(const k of [-1,1])piping(s,nose.map(([y,w,z])=>[k*w,y,z-.018]),.005,antique)
  crest(s)
  spine(s)
 }
 // Three fitted arcs in the sagittal plane. A solid core keeps the crest
 // legible at battlefield size. The tapered tufts break up its silhouette.
 function crest(s){
  const curve=(t,a,b,c,d)=>a*(1-t)**3+3*b*(1-t)**2*t+3*c*(1-t)*t*t+d*t**3
  const point=(t,f,x)=>{
   const y=curve(t,.178,.564,.642,.348),z=curve(t,-.399,-.263,.166,.455)
   if(f<0)return [x,lerp(y,curve(t,.095,.366,.423,.18),-f),lerp(z,curve(t,-.302,-.192,.189,.264),-f)]
   return [x,lerp(y,curve(t,.213,.981,1.04,.512),f),lerp(z,curve(t,-.515,-.363,.413,.839),f)]
  }
  const steps=26
  const row=(f,x)=>Array.from({length:steps+1},(_,i)=>point(i/steps,f,x))
  for(const [bottom,top,width,c,o] of [[-1,-.47,.048,iron,satin],[-.47,-.39,.056,brim,plate],[-.39,-.09,.059,steel,plate],[-.09,0,.068,edge,satin],[0,.929,.079,hair,cloth]]){
   for(const k of [-1,1]){
    const a=row(bottom,width*k),b=row(top,width*k)
    sheet(s,k<0?[a,b]:[b,a],c,o)
   }
   sheet(s,[row(top,-width),row(top,width)],c,o)
   sheet(s,[row(bottom,width),row(bottom,-width)],c,o)
   for(const t of [0,1]){
    const x=t?width:-width
    s.quad(point(t,bottom,-x),point(t,bottom,x),point(t,top,x),point(t,top,-x),c,o.l,o.rough,o)
   }
  }
  // Narrow bronze shoe just beneath the projecting end of the plume.
  s.box(.149,.051,.159,0,.275,.387,antique,{...plate,r:[-.93,0,0]})
  s.box(.14,.065,.049,0,.334,.441,gold,{...gilt,r:[-.93,0,0]})
  const rng=makeRng(1208)
  for(let i=0;i<72;i++){
   const t=i/72
   for(const k of [-1,0,1]){
    const tip=rng.range(.96,1.045),x=k*rng.range(.079,.107),z=rng.range(0,.007)
    const c=mulC(hair,rng.range(.54,1.44))
    const a=point(t,0,k*.069),b=point(t+.017,0,k*.069)
    const d=point(t+z,tip,x),e=point(t+z+.009,tip,x+rng.range(-.007,.007))
    const start=s.P.length
    s.quad(a,b,e,d,c,L_CLOTH,.97)
    s.tri(d,e,point(t+.02,.76,x*.27),c,L_CLOTH,.89)
    s._double(start)
   }
  }
 }
 // A sequence of individually cast, overlapping vertebrae narrows into
 // the horsehair pendant. Step the collar out to clear the back of the helm.
 function spine(s){
  const chain=[[0,.21,-.42],[0,.023,-.407],[0,-.242,-.438],[0,-.487,-.53]]
  for(let i=0;i<3;i++)beam(s,chain[i],chain[i+1],.047-.009*i,hair,{...cloth,rt:.76,n:7})
  for(let j=0;j<8;j++){
   const f=j/7,w=lerp(.144,.048,f),h=w*.8
   const y=.146-.635*(1.39*f-.39*f*f),z=-.448-.116*f*f
   for(const k of [-1,1]){
    const a=[0,y-h*.24,z],b=[k*w*.85,y+h*.14,z+.009]
    beam(s,a,b,h*.38,antique,{...gilt,rt:.54,n:7})
    s.sph(h*.247,...b,antique,{...gilt,w:7,h:5,sc:[1.1,.95,1.09]})
    s.sph(h*.155,k*w*.31,y-h*.5,z-h*.344,iron,{...satin,w:7,h:4,sc:[.9,1.21,.44],r:[0,0,-k*.53]})
   }
   s.sph(h*.5,0,y-h*.31,z,antique,{...plate,w:9,h:6,sc:[1.37,1.04,.93]})
   s.sph(h*.29,0,y-h*.584,z-h*.27,antique,{...gilt,sc:[.83,1.66,.97]})
  }
  for(let i=-2;i<=2;i++){
   const x=i*.011
   const tail=[[x,-.48,-.536],[x*2,-.632,-.568],[x*1.92+.016,-.864,-.589],[x*.69+.036,-1.06+.028*i*i,-.635]]
   for(let j=0;j<3;j++)beam(s,tail[j],tail[j+1],j===2?.019:.021,hair,{...cloth,rt:j===2?.06:1,n:5})
  }
 }
 function cuirass(s){
  // Raised thorax over a flared, ridged abdominal plate.
  shell(s,[[-.028,.347,.243],[.021,.357,.261],[.119,.31,.229],[.279,.338,.254],
   [.435,.392,.263],[.57,.393,.214],[.644,.218,.167],[.645,.004,.003]],steel)
  shell(s,[[.523,.214,.19],[.618,.222,.209],[.681,.19,.177],[.745,.171,.158]],iron)
  shell(s,[[.637,.221,.206],[.654,.216,.2]],antique,gilt)
  shell(s,[[.72,.179,.164],[.731,.176,.163]],edge)
  const ribs=[[.007,.021,.261],[.115,.062,.25],[.234,.17,.184],[.305,.21,.065]]
  for(const k of [-1,1]){
   const half=(x,y,z)=>[k*x,y,z]
   const side=row=>k>0?row:row.reverse()
   const bottom=[[.012,.391,.267],[.084,.338,.281],[.191,.291,.253],[.292,.318,.185],[.377,.351,.066]]
   const chest=[[.013,.47,.296],[.093,.466,.317],[.19,.451,.306],[.313,.459,.211],[.407,.46,.055]]
   const top=[[.01,.61,.212],[.071,.62,.219],[.169,.614,.214],[.302,.609,.162],[.406,.599,.041]]
   sheet(s,[bottom,chest,top].map(row=>side(row.map(p=>half(...p)))),steel)
   piping(s,bottom.map(p=>half(...p)),.013,iron,satin)
   piping(s,ribs.map(p=>half(...p)),.009,edge,plate)
   piping(s,[half(.018,.595,.24),half(.138,.639,.178),half(.238,.615,.153)],.016,antique)
   // Flared pauldrons, with a thin rolled edge and a fabric mantle.
   const shoulder=new Soup()
   shell(shoulder,[[-.017,.002,.002],[-.017,.212,.247]],recess,satin)
   shell(shoulder,[[0,.213,.248],[.102,.194,.225],[.168,.144,.181],[.193,.075,.098],[.198,.003,.004]],steel)
   shell(shoulder,[[-.017,.212,.247],[0,.218,.251],[.012,.214,.25]],brim)
   s.merge(shoulder,{p:half(.44,.409,0),r:[-.11,.015,k*-.41]})
   for(let j=0;j<4;j++){
    const a=j*.033
    const drape=[half(.248,.542,.228),half(.374-a,.583+a,.164-a),half(.426-a,.602+a,.048-a),
     half(.451-a,.589+a*.76,-.136),half(.441-a,.529+a,-.241),half(.336-a,.41+a,-.304)]
    piping(s,drape,.047-j*.003,j%2?cloak:C(0x21212a),cloth)
   }
   // A gilded rosette brooch pins each fold at the shoulder.
   const pin=new Soup()
   pin.cyl(.096,.042,0,0,0,brim,{...gilt,n:18,r:[HPI,0,0]})
   pin.cyl(.08,.043,0,0,.006,iron,{...plate,n:18,r:[HPI,0,0]})
   pin.add(gTorus(18,.09),{s:.088,p:[0,0,.022],c:gold,...gilt})
   pin.sph(.029,0,0,.04,gold,gilt)
   for(let i=0;i<8;i++){
    const a=TAU*i/8
    pin.sph(.012,.049*Math.sin(a),.049*Math.cos(a),.034,antique,{...gilt,sc:[1,1.87,1],r:[0,0,-a],w:6,h:4})
   }
   s.merge(pin,{p:half(.282,.539,.235),r:[-.31,k*.535,0]})
  }
  shell(s,[[-.223,.402,.299],[-.061,.348,.266],[.027,.335,.25]],cloak,cloth)
  for(let i=0;i<14;i++){
   const a=TAU*i/14,t=new Soup()
   t.box(.122,.259,.036,0,-.133,.289,iron,{...satin,r:[-.22,0,0]})
   t.ico(.018,0,-.227,.33,antique,{...gilt,d:0})
   s.merge(t,{p:[.064*Math.sin(a),0,0],ry:a})
  }
  shell(s,[[-.034,.365,.279],[.05,.353,.264]],recess,satin)
  for(const y of [-.034,.043])shell(s,[[y,.367,.281],[y+.013,.365,.28]],brim)
  s.box(.118,.106,.042,0,.013,.28,antique,{...gilt,r:[0,0,PI/4]})
  s.box(.071,.071,.041,0,.013,.298,iron,{...plate,r:[0,0,PI/4]})
 }
 function mantle(s){
  // Local origin at the nape. Gravity keeps the lower hem below the
  // shoulders as it trails the march. Flatten the centre under the chain.
  const rows=[]
  for(let j=0;j<=10;j++){
   const f=1-j/10,row=[]
   for(let i=0;i<=36;i++){
    const u=1-i/18,a=Math.abs(u),fold=Math.cos(u*PI*6)
    row.push([u*(.424+.17*Math.sqrt(f)),-f*(1.176-.11*a*a+.027*fold),
     -.282-.318*f+.216*a**4+(.013+.045*f)*fold,mulC(cloak,1.09+.29*fold)])
   }
   rows.push(row)
  }
  const start=s.P.length
  sheet(s,rows,cloak,cloth)
  s._double(start)
  const collar=[[-.137,.404,.303,-.085],[.018,.362,.296,-.085],[.095,.289,.272,-.072],
   [.142,.23,.216,-.064],[.14,.156,.173,-.034]]
  sheet(s,collar.map(([y,rx,rz,z],i)=>Array.from({length:32},(_,j)=>{
   const a=TAU*j/32
   return [Math.sin(a)*rx,y-.145*Math.max(0,-Math.cos(a))**3*(1-i/4),z+rz*Math.cos(a)]
  })),wool,cloth,true)
 }
 piece('king',cuirass)
 piece('crown',helm)
 piece('mantle',mantle)
 piece('greave',s=>{
  shell(s,[[-.505,.091,.11],[-.392,.079,.087],[-.189,.118,.12],[-.135,.106,.108],[-.013,.126,.135]],iron,satin,12)
  s.sph(.118,0,-.473,.044,iron,{...satin,sc:[1,.62,1.56]})
  s.sph(.112,0,-.167,.064,steel,{...plate,sc:[1,1.21,.67]})
  s.cyl(.123,.022,0,-.227,0,brim,plate)
 },2)
 piece('vambrace',s=>{
  shell(s,[[-.346,.078,.072],[-.307,.082,.084],[-.12,.113,.107],[-.051,.102,.105],[.015,.097,.095]],steel)
  for(const [r,y] of [[.114,-.091],[.086,-.293]])s.cyl(r,.02,0,y,0,antique,gilt)
  s.sph(.091,0,-.356,0,iron,{sc:[.95,1.08,1.15],...satin})
  for(let i=0;i<3;i++)s.box(.135,.035,.055,0,-.392+i*.039,.073,steel,plate)
 },2)
 piece('rerebrace',s=>{
  s.sph(.124,0,-.167,0,iron,{sc:[1,1.94,.98],...satin})
  s.sph(.105,0,-.339,0,steel,satin)
 },2)
 piece('xiphos',s=>{
  s.cyl(.034,.322,0,.006,0,recess,satin)
  s.ico(.064,0,-.182,0,antique,gilt)
  s.box(.367,.052,.084,0,.153,0,antique,plate)
  for(const k of [-1,1])s.sph(.046,k*.177,.149,0,gold,gilt)
  shell(s,[[.17,.064,.021],[.383,.043,.017],[.815,.065,.018],[1.016,.057,.014],[1.296,.001,.001]],C(0xb9bec4),{...satin,emis:.086},4)
 })
}

function animateAgamemnon(e){
 const t=G.intro?G.sceneTime:G.t
 const gait=e.stride*Math.sin(e.walk)
 const size=e.size, hip=.664-.023*gait*gait
 const root=xf(_M[0],null,e.x,e.y+hip*size,e.z,0,e.dir,0,size,size,size)
 const lift=e.strike
 const body=xf(_M[2],root,0,Math.sin(t*2.19)*.006,0,-.019*gait,.04*gait,0)
 cast.king.put(xf(_M[1],body,0,0,0,0,0,0,1.055,1.19,1.062))
 const lean=.019*Math.sin(t*2.8)+.047*Math.abs(gait)
 cast.mantle.put(xf(_M[1],body,0,.675,0,lean,0,0,1.1,1.062,1))
 cast.crown.put(xf(_M[1],body,0,1.062,0,.045-.061*lift,e.look+.042*Math.sin(t*1.91),0,.835,.849,.835))
 for(const k of [-1,1]){
  // Lift only the advancing foot. Account for the moving toe as the
  // greave rotates so that the other sole stays planted.
  const angle=k*gait*.49, rise=.103*e.stride*Math.max(0,-k*Math.cos(e.walk))
  const sole=.473*Math.cos(angle)+.044*Math.sin(angle)+Math.hypot(.073*Math.cos(angle),.184*Math.sin(angle))
  cast.greave.put(xf(_M[1],root,k*.163,sole-hip+rise,0,angle,k*.076,0))
  const order=k===1?lift:0
  const upper=xf(_M[3],body,k*.471,.56,0,-.054-k*gait*.25-1.78*order,0,k*(.133+.04*order))
  cast.rerebrace.put(upper)
  const arm=xf(_M[4],upper,0,-.338,0,-.415-.582*order,0,0)
  cast.vambrace.put(arm)
  if(k===1){
   const wrist=_rv.set(0,-.36,0).applyMatrix4(arm)
   const grip=_M[5].copy(body).setPosition(wrist)
   cast.xiphos.put(xf(_M[1],grip,0,0,0,1.83-1.96*lift,.126,-.21*lift))
  }
 }
}
