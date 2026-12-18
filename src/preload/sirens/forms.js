import * as T from 'three'
import {random} from './course.js'
import {crests,wordmark} from './crests.js'
const pi=Math.PI, V=(...p)=>new T.Vector3(...p)
export const ink=new T.ShaderMaterial({
side:T.DoubleSide,
vertexShader:'attribute float ink; varying float tone; varying vec3 local; varying float depth; void main(){vec4 p=modelViewMatrix*vec4(position,1.); tone=ink; local=position;depth=-p.z;gl_Position=projectionMatrix*p;}',
fragmentShader: 'varying float depth; varying float tone; varying vec3 local; float hash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}void main(){vec2 p=floor(gl_FragCoord.xy);float grain=hash(floor(local.xy*32.+local.z*13.));float pat=mod(p.x+p.y,2.)*.37+grain*.42+hash(p)*.21;float x=clamp(tone,0.,1.);float b=step(pat,(x-.5)*.82+.50);if(x<.01)b=0.;if(x>.99)b=1.;if(depth>46.&&hash(p) <smoothstep(46.,74.,depth))discard;gl_FragColor=vec4(vec3(b),1.);}'
})
// Small static parts are baked into a mesh in model space, including the engraving.
const cube=new T.BoxGeometry(),sphere=new T.IcosahedronGeometry(1,1)
class Form {
  pts=[];colors=[]
  tri(a,b,c,v){this.pts.push(...a,...b,...c);this.colors.push(v,v,v)}
  quad(a,b,c,d,v){this.tri(a,b,c,v);this.tri(a,c,d,v)}
  solid(geo,x,y,z,w,h,d,v,rot,shade=0){
    const pos=geo.attributes.position,idx=geo.index
    const t=new T.Matrix4().compose(V(x,y,z),rot||new T.Quaternion(),V(w,h,d))
    const arr=[]
    for(let k=0;k<pos.count;k++)arr.push(V().fromBufferAttribute(pos,k).applyMatrix4(t))
    const get=k=>arr[idx?idx.getX(k):k]
    for(let i=0;i<(idx||pos).count;i+=3){
      const a=get(i),b=get(i+1),c=get(i+2)
      const n=shade?V().subVectors(b,a).cross(V().subVectors(c,a)).normalize().dot(V(-.65,.7,.2)):0
      this.tri(a.toArray(),b.toArray(),c.toArray(),v+n*shade)
    }
  }
  box(x,y,z,w,h,d,v,rot=null,sh=0){this.solid(cube,x,y,z,w,h,d,v,rot,sh)}
  orb(x,y,z,w,h,d,v,sh=.3){this.solid(sphere,x,y,z,w,h,d,v,null,sh)}
  pole(a,b,r,v,top=r,n=7,sh=.22){
    const d=V(...b).sub(V(...a)),c=V(...b).add(V(...a)).multiplyScalar(.5)
    const len=d.length()
    if(len<.0001)return
    this.solid(new T.CylinderGeometry(top,r,len,n),c.x,c.y,c.z,1,1,1,v,new T.Quaternion().setFromUnitVectors(V(0,1,0),d.normalize()),sh)
  }
  line(a,b,r,v){for(let i=1;i<a.length;i++)this.pole(a[i-1],a[i],r,v,r,4,0)}
  mesh(){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(this.pts,3))
    geo.setAttribute('ink',new T.Float32BufferAttribute(this.colors,1))
    return new T.Mesh(geo,ink)
  }
}
const rot=(x=0,y=0,z=0)=>new T.Quaternion().setFromEuler(new T.Euler(x,y,z))
function crag(f,x,y,z,w,h,d,rng,n=9){
  let prev=[]
  const a=rng()*pi*2,k=(rng()-.5)*.64,b=(rng()-.5)*.45,seed=Array.from({length:n},()=>.7+rng()*.36)
  for(const [j,R] of [1,.79,.56,.22].entries()){
    const q=[]
    for(let i=0;i<n;i++){
      const angle=a+i*2*pi/n,rad=R*seed[i]*(.94+.14*rng())
      q.push([x+w*(Math.cos(angle)*rad+k*j/3), y+h*(j===0?-.18:[0,.32,.71,.965][j]+rng()*.13), z+d*(Math.sin(angle)*rad+b*j/3)])
    }
    // Continue the base beneath the deepest trough. Foam follows the
    // moving water, so a receding wave reveals rock instead of a gap.
    if(!j)for(let i=0;i<n;i++){
      const a=q[i],b=q[(i+1)%n]
      f.quad(a,b,[b[0],-3,b[2]],[a[0],-3,a[2]],.055+.082*(i%3))
    }
    if(j)for(let i=0;i<n;i++){
      const l=(i+1)%n,A=prev[i],B=prev[l],C=q[l],D=q[i]
      const norm=V(...B).sub(V(...A)).cross(V(...D).sub(V(...A))).normalize()
      const lit=norm.dot(V(.62,-.57,-.44)),v=.015+.72*Math.max(0,lit)+.04*rng()
      f.tri(A,B,C,v);f.tri(A,C,D,v*(.48+rng()*.58))
      if(lit>.18||rng()<.22)f.tri(D,C,[D[0]*.89+A[0]*.11,D[1]*.89+A[1]*.11,D[2]*.89+A[2]*.11],.99)
    }
    prev=q
  }
  for(let k=1;k<n-1;k++)f.tri(prev[0],prev[k],prev[k+1],.74)
}
export function reef(i){
  const f=new Form(),rng=random(153+i*57)
  crag(f,.02,0,0,1.31,1.72+.37*rng(),1.19,rng)
  for(let k=-1;k<=1;k+=2){
    crag(f,k*.96,0,k*.41,.86,.86+(k===1?1.17:.29)+.5*rng(),1,rng)
    crag(f,k*.46,0,1,.81,.73,.58,rng)
  }
  f.colors=f.colors.map(v=>v>.97?1:.065+v*.83)

  return f.mesh()
}
// The deck is only a few dozen pixels wide. Use one anatomy for the
// whole crew, with distinct light and dark silhouettes at that scale.
// Hip to crown is 0.70 units. A standing man is just under seven heads
// high. Keep faces in deep shadow and carve the edges which catch moonlight.
function sailor(f,king=false,style=0){
 const dark=king?.045:.19
 f.pole([0,-.02,0],[0,.365,0],.117,dark,.168,10,.14)
 f.pole([-.151,.387,0],[.151,.387,0],.074,dark,.074,8)
 f.pole([0,.398,0],[0,.54,0],.055,.51,.047)
 if(king){
   // Hammered bell cuirass with turned edges, shoulder plates and a skirt
   // of separate leather strips. The crossed rope lies over the metal.
   f.pole([0,.047,0],[0,.42,0],.12,.065,.173,12,.14)
   f.pole([0,.041,0],[0,.08,0],.15,.84,.131,12)
   f.pole([0,.089,0],[0,.119,0],.139,.03,.14,12)
   for(const k of [-1,1]){
     f.orb(k*.082,.34,.116,.09,.072,.046,.12,.21)
     f.line([[0,.377,.17],[.08*k,.395,.15],[.148*k,.36,.105]],0,.008,.9)
     f.line([[0,.4,.164],[k*.105,.45,.113],[k*.16,.448,.077]],0,.012,1)
     f.line([[0,.39,.156],[k*.093,.431,.13],[k*.149,.432,.088]],0,.007,.33)
     f.orb(k*.159,.398,0,.084,.064,.094,.18,.34)
     f.pole([k*.173,.421,0],[k*.191,.365,-.01],.072,.26,.088,9)
     f.pole([k*.191,.36,-.01],[k*.19,.378,-.01],.09,.92,.086,9)
     f.orb(k*.139,.414,.093,.018,.018,.013,1,0)
     f.pole([k*.115,-.122,.06],[k*.092,.081,.017],.071,.063,.074)
     for(let j=0;j<3;j++){
       const a=(.17+.335*j)*k
       f.box(.192*Math.sin(a),-.077,.153*Math.cos(a),.051,.186,.018,.15+j*.11,rot(-.12,a,.16*k))
       f.orb(.208*Math.sin(a),-.14,.178*Math.cos(a),.008,.009,.007,.99)
     }
   }
 }else{
   for(const k of [-1,1]){
     f.pole([k*.139,.393,0],[k*.188,.341,.014],.065,.67,.057)
     f.line([[.135*k,.45,.047],[k*.07,.398,.138],[0,.365,.171]],0,.014,.92)
   }
   f.pole([0,.013,0],[0,.053,0],.127,.84,.125)
 }
 f.orb(0,.59,.012,.077,.099,.088,.61,.38)
 for(const k of [-1,1]){
   f.orb(k*.074,.565,.016,.015,.031,.017,.73)
   f.pole([.006*k,.591,.099],[.061*k,.606,.076],.009,0,.007,5,0)
   f.pole([.014*k,.582,.094],[.049*k,.587,.085],.005,0,.004,5,0)
   f.pole([.021*k,.587,.097],[.036*k,.588,.093],.003,1,.003,5,0)
   f.tri([k*.019,.562,.099],[k*.059,.579,.08],[k*.049,.543,.076],.04)
   f.pole([k*.068,.56,.036],[k*.039,.483,.067],.024,.026,.023,6)
   f.pole([k*.008,.525,.104],[k*.052,.501,.082],.012,.02,.017,6,0)
 }
 f.pole([0,.594,.088],[0,.537,.119],.008,.93,.013,5)
 f.pole([0,.459,.071],[0,.511,.066],.027,.04,.061,8)
 if(!king){
   f.orb(0,.646,-.01,.086,.064,.095,.035,.08)
   for(const k of [-1,1])f.orb(.069*k,.608,-.026,.024,.049,.041,.045,.08)
   if(style===1)f.pole([0,.626,0],[0,.642,0],.091,.93,.09,12)
   if(style===2)f.orb(0,.661,-.096,.042,.042,.047,.13,.2)
   return
 }
 // A ridged bronze helmet. Cut the dark visor under a double brow rim.
 f.orb(0,.632,-.002,.101,.109,.117,.34,.41)
 f.pole([0,.605,0],[0,.623,0],.108,.045,.112,14,0)
 f.pole([0,.63,0],[0,.64,0],.111,.95,.107,14)
 f.box(0,.584,.111,.113,.043,.018,0)
 for(const k of [-1,1]){
   f.line([[0,.593,.133],[.044*k,.612,.122],[.085*k,.624,.079],[.105*k,.587,-.004]],0,.011,1)
   f.line([[.015*k,.578,.124],[.045*k,.585,.122]],0,.004,1)
   const a=[.098*k,.62,.057],b=[.102*k,.543,.043],c=[.045*k,.473,.107],d=[.034*k,.547,.122]
   f.quad(a,b,c,d,k<0?.69:.19)
   f.tri(a,d,[k*.07,.595,.112],.91)
   f.line([a,b,c,d,[k*.068,.588,.114]],0,.007,.92)
   f.line([[.08*k,.553,.073],[.05*k,.502,.106]],0,.007,.02)
   f.orb(.091*k,.578,.082,.012,.012,.011,.94)
 }
 f.pole([0,.639,.119],[0,.523,.135],.013,.85,.009,5)
 f.pole([0,.666,.114],[0,.743,-.004],.015,1,.014)
 // Swept horsehair crest, with a pale comb and incised strands.
 const arc=(u,h)=>[0,.643+h*Math.cos(u),-.019-h*Math.sin(u)]
 for(let i=0;i<25;i++){
   const a=-.83+i*.112,b=a+.113
   const r=.244+.014*Math.sin(29*a)-.06*Math.max(0,a-1.29)
   f.pole(arc(a,.121),arc(b,.121),.023,.88,.022,6)
   for(const k of [-1,1]){
      const point=(u,h,w)=>[k*w,...arc(u,h).slice(1)]
      f.quad(point(a,.139,.021),point(b,.139,.021),point(b+.14,r,.031),point(a+.14,r,.031),i%5===0?.71:.036)
      f.quad(point(a+.14,r,0),point(b+.14,r,0),point(b+.14,r,.031),point(a+.14,r,.031),i%4?.74:0)
   }
 }
}
function boundKing(){
 const body=new Form(),f=new Form()
 // The upright is at z=0. His back rests against it, feet braced on
 // two planks. The ropes loop behind the timber as well as both arms.
 const hip=.61,depth=.215
 sailor(body,true)
 for(const k of [-1,1]){
   body.pole([.081*k,0,0],[.138*k,-.274,.072],.084,.12,.066)
   body.pole([.138*k,-.274,.072],[.167*k,-.56,.062],.068,.98,.043)
   body.pole([.167*k,-.56,.03],[.167*k,-.576,.186],.053,.17,.041)
   body.pole([k*.18,.411,0],[k*.212,.15,-.06],.061,.34,.059)
   body.pole([k*.209,.175,-.052],[k*.204,.214,-.041],.064,.92,.063)
   body.pole([k*.145,-.318,.072],[k*.163,-.497,.061],.069,.28,.049)
   body.pole([k*.145,-.309,.072],[k*.146,-.33,.072],.072,.95,.071)
   body.pole([k*.212,.15,-.06],[k*.14,-.082,-.207],.058,.95,.044)
   body.orb(k*.117,-.086,-.205,.056,.068,.052,.9)
   body.pole([.109*k,-.123,.032],[.068*k,.081,0],.111,.05,.119)
 }
 // Heavy crossed turns stand out against the unpatterned chiton.
 function wrap(h,tilt,r){
   const cord=[]
   for(let j=0;j<=24;j++){
     const a=j*Math.PI/12,x=.282*Math.sin(a)
     cord.push([x,h+x*tilt,-.06+.275*Math.cos(a)])
   }
   f.line(cord,0,r+.009,0)
   for(const p of cord)p[2]+=.014
   f.line(cord,0,r,1)
 }
 wrap(.229,.49,.021);wrap(.229,-.49,.021)
 wrap(.049,.02,.022);wrap(-.021,.02,.018)
 f.orb(.172,.013,.184,.061,.068,.049,1,0)
 f.line([[.17,.02,.19],[.225,-.14,.204],[.263,-.19,.155]],0,.022,1)
 f.line([[.156,.014,.19],[.151,-.13,.215],[.18,-.26,.197]],0,.022,1)
 const figure=body.mesh()
 const cord=f.mesh();cord.name='Bindings';figure.add(cord)
 figure.name='Odysseus';figure.position.set(0,hip,depth)
 return figure
}
export function galley(){
 const ship=new T.Group(),bow=new T.Group(),stern=new T.Group()
 const fore=new Form(),aft=new Form(),sail=new Form(),oars=[]
 ship.add(bow,stern)
 const stations=[[-3.02,.026,.91],[-2.28,.55,.66],[-1.2,.83,.54],[.2,.94,.51],[1.1,.86,.55],[1.97,.64,.69],[2.56,.24,.96],[2.72,.05,1.11]]
 for(let j=1;j<stations.length;j++){
   const [z,r,h]=stations[j-1],[Z,R,H]=stations[j]
   const f=Z<=.2?fore:aft
   f.quad([-r,h,z],[r,h,z],[R,H,Z],[-R,H,Z],.105)
   for(const k of [1,-1]){
     f.quad([r*k,h,z],[R*k,H,Z],[R*k*.55,-.22,Z],[r*k*.55,-.22,z],k>0?.02:.28)
     for(const [v,a,b] of [[1,0,.058],[0,.06,.15],[.98,.18,.235]])f.quad([r*k,h-a,z],[R*k,H-a,Z],[R*k,H-b,Z],[r*k,h-b,z],v)
     f.pole([r*k,h+.09,z],[R*k,H+.09,Z],.057,1)
   }
 }
 for(let j=-6;j<=6;j++)(j<=0?fore:aft).box(0,.58,j*.23,1.46,.084,.075,.06)
 fore.line([[0,.84,-2.78],[0,1.45,-3.14],[0,1.6,-2.97],[0,1.49,-2.87]],0,.069,.95)
 aft.line([[0,.67,2],[0,1.41,2.76],[0,1.64,2.51],[0,1.52,2.34]],0,.074,.94)
 for(const k of [-1,1]){
   const paddle=new Form()
   paddle.pole([-.41*k,.158,0],[.97*k,-.668,0],.031,.87,.044,5)
   paddle.pole([.97*k,-.668,0],[1.36*k,-.877,0],.078,1,.097,5)
   // Leave a clear place amidships for the mast and lashings.
   for(const [i,z] of [-1.55,-.91,.396,1.104].entries()){
     const sailorForm=new Form(),pulling=new Form()
     sailor(sailorForm,false,(i+(k>0?2:0))%3)
     for(const a of [-1,1]){
       pulling.pole([.163*a,.4,0],[.178*a,.201,.122],.055,.84,.049)
       pulling.pole([.178*a,.201,.122],[.094*a,.221,.243],.047,.93,.037)
     }
     const front=z<.2,f=front?fore:aft,end=front?bow:stern
     const x=k*(Math.abs(z)>1?.49:.56),pin=z+.246
     f.box(x,.677,z,.374,.101,.244,.21)
     f.pole([k*.84,.63,z],[k*.93,.66,z],.207,1,.209,10)
     f.pole([k*.93,.66,z],[k*.94,.67,z],.145,0,.145,10,0)
     for(const a of [-1,1])f.pole([x+a*.073,.734,z],[x+a*.09,.678,z+.29],.064,.26)
     const crew=sailorForm.mesh(),blade=paddle.mesh()
     crew.add(pulling.mesh())
     crew.name='Oarsman';crew.position.set(x,.74,z);crew.rotation.y=k*.163
     blade.position.set(.86*k,.807,pin)
     end.add(crew,blade);oars.push({crew,blade,k})
   }
 }
 // The sail covers the centre of the mast. Only the foot and cap are exposed.
 const mast=new T.Group(),yard=new T.Group(),spar=new Form(),rig=new Form()
 spar.pole([0,0,0],[0,1.45,0],.081,.03,.065,10,0)
 spar.pole([0,2.56,0],[0,3.14,0],.065,.03,.052,10,0)
 spar.pole([-.045,0,.066],[-.028,1.45,.045],.026,1,.016,6,0)
 spar.pole([.065,0,.042],[.04,1.45,.032],.015,.85,.008,5,0)
 for(const y of [.182,.256,1.35,1.42])spar.pole([0,y,0],[0,y+.049,0],.097,1,.096,9,0)
 rig.pole([-1.43,2.61,0],[1.43,2.61,0],.052,1)
 rig.quad([0,3.12,0],[0,2.73,0],[-.58,2.76,.06],[-.58,3.15,.06],1)
 rig.tri([-.58,3.15,.06],[-.58,2.76,.06],[-.95,2.92,.16],1)
 for(const k of [1,-1])rig.pole([0,2.94,0],[k*1.31,2.61,0],.022,1)
 const fabric=(x,y,offset=0)=>[x*(1.19+.22*y),1.46+1.12*y-.062*(1-x*x)*(1-y),-.27*Math.sin(y*3.1)*(1-.35*x*x)+offset]
 for(let i=-15;i<15;i++)for(let j=0;j<16;j++){
   const x=i/15,y=j/16,u=(i+1)/15,v=(j+1)/16
   const a=(x+u)*.5,b=(y+v)*.5
   let tone=(j===1||j===14||i===-14||i===13)?.04:(i%5==0?.74:.98)

   if(i===0||j===1||j===14)tone=.72
   else if(i%5===0)tone=.90
   if(i===-14||i===13)tone=.16
   else if(Math.abs(a)<.87&&j>2&&j<13)tone=1
   sail.quad(fabric(x,y),fabric(u,y),fabric(u,v),fabric(x,v),tone)
 }
 // Stitch runs of pixels onto the same curved surface as the linen.
 // A practice prize changes the pennant without covering the wordmark.
 for(const k of [-1,1])rig.pole(fabric(k,1),[k*.72,.03,.6],.019,1)
 // Expose only the length below the foot of the sail as it is reefed.
 const wood=new Form()
 wood.pole([0,0,0],[0,1.03,0],.065,.03,.057,10,0)
 const shaft=wood.mesh()
 shaft.position.y=1.42
 mast.add(shaft)
 const canvas=sail.mesh(),marks=[]
 function stitch(pattern,point){
   const ink=new Form()
   pattern.forEach((row,j)=>{
     for(const m of row.matchAll(/#{1,5}/g)){
       const x=m.index,u=x+m[0].length
       ink.quad(point(x,j),point(u,j),point(u,j+1),point(x,j+1),0)
     }
   })
   return ink.mesh()
 }
 const logoScale=.68
 canvas.add(stitch(wordmark,(i,j)=>fabric(
   (i-wordmark[0].length/2)*.025*logoScale,
   .5+(wordmark.length/2-j)*.035*logoScale,.022
 )))
 for(const [,pattern] of crests){
   const mark=stitch(pattern,(i,j)=>[-.54+i*.024,3.113-j*.026,.075])
   marks.push(mark);yard.add(mark)
 }
 yard.add(rig.mesh(),canvas)
 const captain=boundKing()
 mast.add(spar.mesh(),yard,captain)
 mast.position.set(0,.615,-.464);bow.add(mast)
 for(const k of [-1,1])aft.pole([k*.89,.69,1.08],[k*.61,.39,1.7],.025,.93)
 // The split runs along the central rib. The broken end grain is hidden
 // below the intact deck until the bow and stern pitch apart.
 const splinters=[]
 for(const [end,f,dir] of [[bow,fore,1],[stern,aft,-1]]){
    f.quad([-.94,.51,.2],[.94,.51,.2],[.52,-.22,.2],[-.52,-.22,.2],.14)
    end.add(f.mesh())
    const edge=new Form()
    for(let j=-5;j<=5;j++){
      const x=j*.16,len=.15+.46*(.5+.5*Math.sin(j*7.91+dir*3.55))
      edge.tri([x-.08,.5,.2],[x+.08,.51,.2],[x+.075,.46+.09*Math.cos(j),.2+dir*len],j%2?.42:1)
    }
    const jagged=edge.mesh()
    jagged.visible=false;end.add(jagged);splinters.push(jagged)
 }
 return {ship,mast,yard,captain,canvas,shaft,marks,oars,bow,stern,splinters}
}

export function flotsam(){
 // One set of floating boards, snapped blades and loose fittings, reused
 // after a retry. Each has its own spin, ballistic flight and waterline.
 const rng=random(390711),driftwood=new T.Group()
 for(let j=0;j<21;j++){
    const f=new Form(),len=.31+rng()*.97
    if(j<4){
       f.pole([-.9,0,0],[.48,0,0],.046,.92,.035,5)
       f.box(.52,0,0,.52,.06,.19,1)
    }else if(j<8){
       f.pole([0,-.05,0],[0,.06,0],.21,1,.24,10)
       f.pole([0,.06,0],[0,.075,0],.16,0,.16,10)
    }else{
       const w=.045+rng()*.15
       f.box(0,0,0,len,w*.42,w,.85,null,.28)
       f.tri([len*.5,0,-w/2],[len*.5,0,w/2],[len*.74,.04,w/2],.93)
       f.box(0,.005,w*.52,len,.037,.012,.04)
    }
    const board=f.mesh()
    const a=j*2.4,k=.9+rng()*2.64
    board.userData={x:Math.sin(a)*k,z:Math.cos(a)*k*.71,
       start:rng()*.22+(j<4?0:.08),rise:1.34+3.76*rng(),spin:rng()*16-8,phase:a,
       soak:j%3===0?5:1.47+rng()*.79}
    driftwood.add(board)
 }
 return driftwood
}
// Jagged perch and a separate rig for the singer's wings, head and raised arms.
export function siren(){
 const island=new T.Group(),base=new Form(),body=new Form(),skull=new Form(),bird=new T.Group()
 const rng=random(557)
 crag(base,0,0,0,2.42,2.27,1.88,rng)
 for(let i=0;i<9;i++){
  const x=Math.sin(i*2.39),z=Math.cos(i*2.39)
  crag(base,x*1.66,0,z*1.22,.78,.31+rng()*.79,1,rng,7)
 }
 for(let i=0;i<49;i++){
  const a=i/49*2*pi
  base.box(2.17*Math.sin(a),.06,1.73*Math.cos(a),.34*rng()+.12,.026,.127,.96)
 }
 island.add(base.mesh());bird.position.y=2.04;island.add(bird)
 body.pole([0,.02,0],[0,1.06,0],.58,.63,.224,10)
 for(let i=0;i<7;i++){
   body.tri([.07,1,.05],[Math.cos(i)*.59,.013,Math.sin(i)*.68],[Math.cos(i+.42)*.59,.06,Math.sin(i+.42)*.68],i%2?.2:.91)
 }
 body.pole([0,.91,0],[0,1.57,.036],.19,.89,.35)
 body.orb(0,1.51,.01,.39,.21,.25,.77)
 body.pole([0,1.55,0],[0,1.91,.014],.106,.92,.069)
 // Profile of a wind-blown singer, with a hinged mouth.
 skull.orb(0,.19,.022,.274,.369,.286,.95,.09)
 skull.orb(0,.005,.078,.192,.147,.187,.95,.12)
 skull.pole([0,.24,.278],[0,.094,.355],.029,.9,.043)
 skull.orb(0,.306,-.105,.354,.356,.328,.04,.14)
 const lips=new Form()
 lips.orb(0,0,0,.082,.045,.021,0,0)
 const mouth=lips.mesh();mouth.name='lips';mouth.position.set(0,.027,.291)
 bird.add(body.mesh())
 const head=new T.Group();head.position.y=1.817;head.scale.setScalar(.66);bird.add(head)
 head.add(mouth)
 for(let i=0;i<9;i++){
   const h=i*.101
   const arc=(u,j)=>[.1+u*(1.34+h*.86),.601-h*.69-u*.63+.17*Math.sin(u*7+2*h)+j,-.14-.46*u-h*.07]
   for(let j=0;j<12;j++){
     const a=j/12,b=(j+1)/12
     skull.quad(arc(a,0),arc(b,0),arc(b,-.153*(1-b)),arc(a,-.153*(1-a)),.045)
     if(i%2===0)skull.pole(arc(a,0),arc(b,0),.026,.87,.018,4)
   }
 }
 for(const k of [-1,1]){
   skull.line([[.048*k,.222,.314],[.117*k,.193,.309],[.219*k,.241,.225]],0,.022,0)
   skull.line([[0,.44,.242],[k*.16,.39,.224],[k*.31,.2,.143],[k*.37,-.08,.1],[k*.28,-.24,.18]],0,.065,.08)
   skull.line([[0,.48,.27],[k*.15,.445,.257],[k*.325,.291,.168]],0,.021,.91)
   skull.orb(k*.237,.014,.165,.045,.068,.041,.79)
   const wing=new Form(),arm=new Form()
   arm.line([[0,0,0],[k*.29,-.12,.28],[k*.48,.31,.55]],0,.085,.94)
   arm.orb(k*.49,.345,.58,.086,.115,.092,.92)
   const out=arm.mesh();out.name='arm';out.position.set(k*.31,1.54,.02);bird.add(out)
   // Primary feathers overlap the shorter, brighter coverts.
   for(let j=0;j<13;j++){
    const u=j/13,x=k*(1.86-.8*u+.15*Math.sin(u*4)),y=1.41-u*2.7
    const p=[k*.16,-.49*u,0],q=[k*(1.03-.41*u),.86-u*1.29,-.04]
    wing.tri(p,q,[x,y,-.21],.63)
    wing.tri([k*.19,.07-u*.55,.055],[k*1.12,1.04-u*1.81,.02],[x,y,-.154],.75)
    wing.pole(q,[x,y,-.065],.041,.11,.008,4)
    wing.pole(p,[k*(1.44-.48*u),1.04-1.7*u,.07],.075,j%3?.8:.23,.015,4)
   }
   const w=wing.mesh();w.name='wing';w.position.set(k*.27,1.38,-.34);bird.add(w)
 }
 head.add(skull.mesh())
 bird.scale.setScalar(1.38)
 // Skerries taper off ahead of and behind the central perch. Keep
 // them in the same collision ellipse as the singer, not across the gap.
 const shelf=new Form()
 for(const end of [-1,1]){
   for(let j=0;j<5;j++){
     const x=(rng()-.5)*(2.3-.32*j),z=end*(1.65+.63*j)
     crag(shelf,x,-.06,z,1.05-.13*j,.6+rng()*(1.06-.16*j),.94,rng,7)
   }
 }
 island.userData.shelf=shelf.mesh()
 island.add(island.userData.shelf)
 return island
}
// Grounded, stern first. The irregular ends of each strake stop at a
// different rib. Leave the gaps open so the sea actually breaks through.
export function wreck(large,broken=false){
 const f=new Form(),rng=random(large?2893:7341)
 const section=(u,v,k)=>{
   const stem=u*u*u,heel=.17*k*(1-u)
   const x=-2.62+4.48*u+v*(.39*u-.21)
   const y=-2.37+2.33*u+1.04*stem+v*(2.21+.3*u)+heel
   const z=k*(.57+.68*v)*(1-.96*stem)
   return [x,y,z]
 }
 const N=14,shade=[.06,.22,.04,.32,.12,.04,.21,.02]
 for(const k of [-1,1]){
   for(let i=0;i<N;i++){
     const a=i/N,b=(i+1)/N
     for(let j=0;j<8;j++){
       const lo=j/8,hi=(j+1)/8-.011
       const torn=3+((j*7+(k+1)*3)%6)
       if(i<torn||i===8&&j===5||i===9&&j===6)continue
       const A=section(a,lo,k),B=section(b,lo,k),C=section(b,hi,k),D=section(a,hi,k)
       if(i===torn){
         A[0]-=rng()*.78;D[0]-=rng()*.48
         f.tri(A,D,[A[0]-.51,A[1]+.09,A[2]+k*.12],.49)
       }
       f.quad(A,B,C,D,shade[j]+rng()*.075)
       if(j===7||j===4||j===1){
         f.pole(D,C,j===7?.078:.032,j===7?1:.83,undefined,5,.15)
       }
     }
     if(i<10){
       const h=.52+.52*rng(),a0=section(a,0,k)
       const tip=section(a,h,k)
       tip[0]-=rng()*.48
       f.pole(a0,tip,.087,.43,.066,5,.46)
       f.pole(tip,[tip[0]-.14,tip[1]+.18+rng()*.46,tip[2]+.08*k],.071,1,.008)
       f.pole(tip,[tip[0]+.044,tip[1]+.16,tip[2]],.053,.72,.011)
     }else{
       f.quad(section(a,.95,k),section(b,.95,k),section(b,.95,0),section(a,.95,0),.21)
     }
   }
   // The painted eye is still visible on the high cheek of the bow.
   const eye=(u,v)=>{
     const p=section(u,v,k);p[2]+=.054*k
     return p
   }
   const A=eye(.775,.82),B=eye(.868,.69),C=eye(.968,.795),D=eye(.87,.926)
   f.quad(A,B,C,D,1)
   const [x,y,z]=eye(.866,.816)
   f.orb(x,y,z,.194,.199,.139,0,0)
   f.orb(x-.045,y+.054,z+.138*k,.052,.05,.03,1,0)
   f.line([eye(.767,.895),eye(.845,.985),eye(.965,.94)],0,.041,1)
   // Broken oars and two bronze shields hanging from their straps.
   for(const u of [.53,.65]){
     const [x,y,z]=section(u,.97,k)
     f.pole([x,y,z],[x-.19,y-.4,z+.08*k],.044,.82)
     f.pole([x-.19,y-.4,z+.08*k],[x-.19,y-.4,z+.18*k],.277,.97,.278,12,0)
     f.pole([x-.19,y-.4,z+.18*k],[x-.19,y-.4,z+.2*k],.207,.04,.204,12,0)
     f.orb(x-.19,y-.4,z+.21*k,.087,.087,.069,.91)
   }
   f.pole(section(.37,.34,k),[-1.56,.46,k*1.48],.065,.88,.036)
 }
 // High, hooked stem with a splintered bronze ram at the waterline.
 const stem=[section(1,0,0),section(1,1,0),[2.2,3.87,0],[2,4.2,0],[1.68,4.27,0],[1.47,4.08,0],[1.53,3.89,0]]
 f.line(stem,0,.153,.58)
 f.line(stem.map(([x,y,z])=>[x+.115,y+.075,z+.065]),0,.047,1)
 f.pole([1.12,.07,0],[2.64,1.47,0],.28,.73,.083,6,.48)
 // A torn shroud draped from the stump. The two silhouettes deliberately
 // break at different heights, with only one length of yard still lashed on.
 const mast=large&&!broken?[-1.25,4.94,.12]:[-1.72,3.49,-.16]
 const [x,y,z]=mast
 f.pole([.12,-1.24,0],mast,.21,.57,.109,9,.51)
 for(const dx of [-.22,.028,.152]){
   f.pole([x+dx*.37,y-.11,z],[x+dx,y+.37+rng()*.47,z+dx*.35],.081,.91,.007)
 }
 const yard=broken?[.16,1.08,.56]:large?[.65,y-1.6,.39]:[.32,y-.51,.41]
 f.pole([x-.94,y+.14,0],yard,.082,.85,.044)
 for(let i=0;i<10;i++){
   if(i===2||i===6||i===7)continue
   const rag=(u,v)=>[x-.91+(yard[0]-x+.91)*u+.23*v,y+.14+(yard[1]-y-.14)*u-v,.1+.32*u+.16*v]
   const h=.27+rng()*1.39
   f.quad(rag(i/10,0),rag((i+1)/10,0),rag((i+1)/10,h*.53),rag(i/10,h),i%3===0?.34:.88)
 }
 const rope=(a,b,sag)=>{
   const pts=[]
   for(let i=0;i<=12;i++){
     const u=i/12
     pts.push(a.map((n,j)=>n+u*(b[j]-n)-(j===1?4*u*(1-u)*sag:0)))
   }
   f.line(pts,0,.022,.93)
 }
 rope(mast,stem[2],1.21)
 rope(mast,section(.47,.69,1),.42)
 rope(mast,[-2.17,-.43,.2],.58)
 const mesh=f.mesh()
 if(large){
   // Keep the waterline narrow, but reveal the height of the forecastle.
   mesh.geometry.scale(1.06,broken?1.34:1.2,1.13)
 }else{
   // Less of the smaller wreck is above water, and its snapped yard
   // leans further out over the flooded stern.
   mesh.geometry.scale(.72,.74,.87)
   mesh.geometry.translate(0,-.33,0)
 }
 return mesh
}

export function shark(){
 const pack=new T.Group(),f=new Form()
 // Countershaded spindle, narrowing sharply at the caudal peduncle.
 const sections=[[-1.68,.096],[-1.37,.17],[-.89,.31],[-.4,.5],[.11,.58],[.58,.54],[1,.41],[1.38,.246],[1.59,.061],[1.62,0]]
 const point=(i,j)=>{
   const [x,r]=sections[i],a=j*pi/8
   return [x,r*Math.cos(a)*.88,r*Math.sin(a)*1.12]
 }
 for(let i=1;i<sections.length;i++)for(let j=0;j<16;j++){
   const belly=Math.cos((j+.5)*pi/8)
   const v=belly<-.21?.82:belly<.29?.28:.072+.16*Math.max(0,Math.sin(j*pi/4))
   f.quad(point(i-1,j),point(i,j),point(i,j+1),point(i-1,j+1),v)
 }
 f.tri([-.65,.38,.02],[.36,.41,.02],[-.56,1.48,.02],.27)
 f.line([[.36,.41,.02],[-.56,1.48,.02],[-.47,.78,.02],[-.65,.38,.02]],0,.036,1)
 for(const k of [-1,1]){
   const point=[-.68,-.025,k*1.31]
   f.tri([-.55,.18,k*.4],[.41,.08,k*.48],point,.45)
   f.pole(point,[.41,.08,k*.48],.018,.98,.044)
   f.orb(1,.17,k*.406,.072,.06,.044,.95,0)
   f.orb(1.02,.17,k*.44,.042,.038,.03,0,0)
   for(let j=0;j<3;j++)f.pole([.39+.12*j,.03,.63*k],[.31+.13*j,.28,.56*k],.023,.98)
   f.line([[.81,-.055,k*.52],[1.16,-.096,k*.39],[1.46,-.07,k*.195]],0,.021,.02)
 }
 // Both lobes grow out of the same flexible spindle.
 f.pole([-1.58,0,0],[-1.94,.02,0],.126,.19,.073)
 for(const k of [-1,1]){
   const tip=k>0?[-2.54,.83,0]:[-2.36,-.47,0]
   f.tri([-1.67,.02,0],tip,[-2.04,k*.09,0],.28)
   f.line([tip,[-1.78,.06*k,0]],0,.033,.93)
 }
 const body=f.mesh(),pos=body.geometry.getAttribute('position')
 const rest=pos.array.slice()
 pos.setUsage(T.DynamicDrawUsage)
 pack.add(body)
 // Send a bend from the gills down to the flukes, keeping the snout
 // almost still. This also keeps the forked tail attached on a turn.
 pack.userData.swim=phase=>{
   for(let i=0;i<rest.length;i+=3){
     const x=rest[i],u=Math.max(0,.52-x)/3.06
     const flex=Math.sin(phase-4.1*u)
     pos.array[i]=x+.124*u*u*flex*flex
     pos.array[i+2]=rest[i+2]+.73*u*u*flex
   }
   pos.needsUpdate=true
 }
 return pack
}

export function shoal(i){
 const group=new T.Group(),birds=new T.Group()
 group.add(reef(i),birds)
 for(let j=0;j<3;j++){
   const gull=new T.Group()
   for(const k of [-1,1]){
     const wing=new Form()
     wing.tri([0,0,0],[k*.28,.25,0],[k*.26,.1,.07],1)
     wing.tri([k*.28,.25,0],[k*.26,.1,.07],[k*.62,.11,0],.99)
     gull.add(wing.mesh())
   }
   birds.add(gull)
 }
 group.userData.flock=birds
 return group
}

// A few columns mark the first fork on a small outcrop.
function shrine(f,x,y,z,k){
 const step=(dy,w,h,d,v)=>f.box(x,y+k*dy,z,k*w,k*h,k*d,v)
 step(0,5.77,.24,3.71,.83);step(.17,5.37,.18,3.42,.49)
 step(1.55,4.64,2.6,1.98,.026)
 for(let i=-2;i<=2;i++){
   const h=i>0?(i===1?.83:1.65):2.66,u=x+1.1*k*i
   f.pole([u,y+.24*k,z+1.46*k],[u,y+h*k,z+1.46*k],k*.206,.75,k*.158,8,.31)
   if(h>2)f.box(u,y+2.7*k,z+1.46*k,.54*k,.2*k,.5*k,1)
 }
 f.box(x-1.1*k,y+2.95*k,z+1.46*k,3.1*k,.24*k,.54*k,.87)

}
export function island(){
 const f=new Form(),rng=random(96)
 crag(f,0,0,0,2.47,2.04,2.1,rng)
 for(const side of [-1,1]){
   crag(f,side*1.24,0,.71,1.12,1.43,1.16,rng)
   crag(f,side*.88,0,1.37,1,.78,1.36,rng)
 }
 shrine(f,0,1.76,-.26,.59)
 return f.mesh()
}
// Low palms leaning out over the sand. Each frond curves down from its
// own midrib, with a comb of leaflets catching the moon on one edge.
function palm(f,x,y,z,h,lean,rng){
 const trunk=u=>[x+lean*(u+.31*Math.sin(u*2.6)),y+h*u,z+.52*u*u]
 for(let n=0;n<11;n++){
   const r=h*(.032-.0014*n)
   f.pole(trunk(n/11),trunk((n+1)/11),r,0,r*.85,6,0)
   const a=trunk(n/11),b=trunk((n+1)/11)
   f.pole([a[0]-r,a[1],a[2]],[b[0]-.83*r,b[1],b[2]],.022,.96,.018,4,0)
 }
 const [a,b,c]=trunk(1)
 for(let j=0;j<13;j++){
   const theta=j*2.4+.27,reach=h*(.27+.25*rng()),rise=.57+.47*rng(),bend=.69+.54*rng()
   const dx=Math.cos(theta),dz=Math.sin(theta)
   function leaf(t,k=0){
     const w=k*reach*.15*Math.sin(t*pi)**.64
     return [a+reach*dx*t-w*dz,b+reach*t*(rise-t*bend)-Math.abs(w)*1.32,c+reach*dz*t+w*dx]
   }
   for(let n=0;n<9;n++){
     const u=n/9,v=(n+1)/9
     const A=leaf(u),B=leaf(v)
     f.pole(A,B,.048,j%3===0?.9:.031,.019,4,0)
     for(const k of [-1,1]){
       const tip=leaf(Math.min(1,v+.044),k*(.72+rng()*.71))
       f.tri(A,B,tip,0)
       f.quad(A,B,leaf(v,k*.56),leaf(u,k*.7),0)
       if(k<0&&n<6)f.pole(leaf(v,k*.56),leaf(u,k*.7),.021,.94,.01,4,0)
     }
   }
 }
}
export function cove(){
 const f=new Form(),rng=random(476)
 // Two uneven ridges fall into a crescent of pale sand. The zero
 // contour of the beach is also the origin of the breaking swash.
 const ground=(x,d)=>{
    const shore=7.18+Math.min(.037*x*x,2.78)
    const height=(cx,depth,width,len)=>Math.exp(-(((x-cx)/width)**2+((d-depth)/len)**2))
    const slope=Math.min(1,Math.max(0,(d-3)/5))
    const spine=11.4*height(6.4,15,7,5.3)+4.91*height(-9.8,13,5.4,5.1)+4.4*height(-.4,21,11,7)
    const folds=1.03*Math.sin(x*.65+d*.5)+.53*Math.cos(x*1.2-.56*d)+.29*Math.sin(2.33*x+1.46*d)
    const y=Math.min(d*.204,1.45)+slope*(spine+folds)-.047*Math.max(0,Math.abs(x)-15)**2-.14*Math.max(0,d-24)**2
    return [x,y,shore-d]
 }
 for(let i=-30;i<30;i++)for(let j=-2;j<22;j++){
    const x=i*.78,d=j<4?j*1.12:4.48+(j-4)*1.46
    const r=d+(j<4?1.12:1.46)
    const a=ground(x,d),b=ground(x+.78,d),c=ground(x+.78,r),e=ground(x,r)
    const v=V(...b).sub(V(...a)).cross(V(...e).sub(V(...a))).normalize().dot(V(-.83,.19,.36))
    // The left faces catch moonlight, while the leeward faces stay black.
    const haze=Math.min(1,Math.max(0,(d-4)*.18))
    const shade=j<4?[.15,.18,.41,.75,.68,.47][j+2]:.086+.182*haze+.467*Math.max(-.56,v)
    f.tri(a,b,c,shade);f.tri(c,e,a,shade*(.89+.16*rng()))
 }
 for(let j=0;j<185;j++){
    const x=(rng()-.5)*28,d=4.7+rng()*2.43
    const [,y,z]=ground(x,d)
    if(y<.6)continue
    const h=.37+rng()*.93
    if(j%6===0)f.orb(x,y+.58*h,z,.32,1.54*h,.36,0,.107)
    else f.orb(x,y,z,h,.65*h,.83*h,.004,.12)
 }
 // Backlit fringe along the treetops.
 for(let i=0;i<43;i++){
    const x=i*.43-9,d=5+.21*Math.sin(x*2)
    const [,y,z]=ground(x,d)
    const h=.77+.31*Math.sin(1.61*x)+.23*Math.cos(2.39*x)
    f.orb(x,y,z,.68,h,.61,.07,.23)
 }
 // Parallel marks along the receding waterline.
 for(let j=0;j<91;j++){
    const x=(rng()-.5)*16,d=.33+rng()*3.84,w=.21+rng()*.94
    const [,y,z]=ground(x,d)
    f.tri([x,y+.031,z],[x+w,y+.025,z+.074*x*w],[x+.15,y+.042,z-.067],j%3?.13:1)
 }
 for(const side of [-1,1]){
    for(let j=0;j<14;j++){
       const u=j/13,x=side*(6.13+4.1*u+.48*Math.sin(4.76*u+side)+rng()*.58)
       crag(f,x,-.2,22.47-20*u,1.74+rng(),1.09+1.64*rng()+1.57*u,2.39,rng,8)
    }
    for(let j=0;j<7;j++)crag(f,side*(11+1.73*j),-.35,3.2-rng()*7,3.27,1.86+rng()*3.3,4.26,rng)
    for(let j=0;j<9;j++)crag(f,side*(4.68+rng()*3),-.11,6.51+rng()*6.94,.67+rng(),.46+rng()*1.2,1.25,rng)
 }
 palm(f,-5.34,.61,4.91,8.81,2.07,rng)
 palm(f,-5.84,.47,5.92,4.27,-.41,rng)
 palm(f,5.83,.62,5.28,6.02,-1.23,rng)
 const island=f.mesh()
 // Distant land breaks the horizon long before the beach comes into view.
 island.material=ink.clone()
 island.material.fragmentShader=ink.fragmentShader
   .replace('grain*.42+hash(p)*.21','grain*.285+hash(p)*.16+.185*mod(p.y,2.)')
   .replace('depth>46.','depth>105.').replace('smoothstep(46.,74.,depth)','smoothstep(105.,161.,depth)')
 return island
}
