import * as T from 'three'
import {wind,taperStart,taperEnd,shelter,waveStrength,eta,smooth} from './course.js'
// The rendered crest and the buoyancy samples use the same cross section.
// A broad back rounds into a steeper face and a trough on its leading edge.
export function rollerHeight(x,z,roll){
 const a=z-roll.x-roll.y*x
 return waveStrength(x*Math.sign(roll.y))*roll.z*(Math.exp(-.22*a*a)-.24*Math.exp(-.16*(a-3.6)**2))
}
export function updateSwell(swell,g,sink){
 // The mass of water reaches full height offshore. Keep it there
 // until the crest has travelled under the entire galley.
 swell.set(0,0,0,0)
 for(const e of g.events){
   if(!e.swell)continue
   const {peak,slant,height,phase}=e.swell
   const age=peak-eta(g,e)
   if(age< -1.68||age>2.7)continue
   const z=-8.7+12.9*age
   const envelope=smooth((age+1.33)/1.29)*smooth((2.7-age)/1.13)
   swell.set(z,6.06*height*envelope*(1-smooth(sink/.74)),slant,phase+age*.76)
   break
 }
}
// One travelling pulse, with a trough on either side. Use the same
// profile for the hull samples and the water mesh below.
export function crestZ(x,w){
 return w.x+w.z*x+.46*Math.sin(.37*x+w.w)+.125*Math.sin(.83*x-.69*w.w)
}
export function swellHeight(x,z,w){
 if(!w.y)return 0
 const a=z-crestZ(x,w)
 const scale=1+.08*Math.sin(.30*x+w.w)+.024*Math.sin(.78*x-.9*w.w)
 const lip=Math.exp(-(a>0?.014:.019)*a*a)
 return w.y*scale*(lip-.14*Math.exp(-.021*(a-13)**2)-.10*Math.exp(-.018*(a+13)**2))
}
const ridge=`
 uniform vec4 swell;
 float ridgeZ(float x){
   return swell.x+swell.z*x+.46*sin(.37*x+swell.w)+.125*sin(.83*x-.69*swell.w);
 }
`
const surface=ridge+`
 uniform float s,clock,windScale;
 uniform vec3 pit,rolls[2];
 vec3 lift(vec2 p){
   float r=length(p-pit.xy);
   float z=p.y;
   p.y-=s;
   vec3 n=vec3(0.);
   WAVES
   n*=windScale;
   for(int i=0;i<2;i++){
     vec3 roll=rolls[i];
     if(roll.z<=0.)continue;
     float front=z-roll.x-roll.y*p.x;
     float back=front-3.6;
     float cap=roll.z*exp(-.22*front*front),trough=.24*roll.z*exp(-.16*back*back);
     float edge=clamp((sign(roll.y)*p.x-${taperStart})/${(taperEnd-taperStart).toFixed(3)},0.,1.);
     float gain=1.-edge*edge*(3.-2.*edge);
     n.x+=gain*(cap-trough);
     n.yz+=gain*vec2(-roll.y,1.)*(-.44*front*cap+.32*back*trough);
     n.y-=sign(roll.y)*6.*edge*(1.-edge)*(cap-trough)/${(taperEnd-taperStart).toFixed(3)};
   }
   if(swell.y>0.){
     float a=z-ridgeZ(p.x);
     float k=a>0.?.014:.019;
     float longArc=.30*p.x+swell.w,shortArc=.78*p.x-.9*swell.w;
     float scale=1.+.08*sin(longArc)+.024*sin(shortArc);
     float b=a-13.,c=a+13.;
     float peak=swell.y*exp(-k*a*a);
     float front=.14*swell.y*exp(-.021*b*b),back=.10*swell.y*exp(-.018*c*c);
     float twist=swell.z+.1702*cos(.37*p.x+swell.w)+.10375*cos(.83*p.x-.69*swell.w);
     n.x+=scale*(peak-front-back);
     n.yz+=scale*vec2(-twist,1.)*(-2.*k*a*peak+.042*b*front+.036*c*back);
     n.y+=(.024*cos(longArc)+.01872*cos(shortArc))*(peak-front-back);
   }
   if(pit.z>.0){
     n.x-=pit.z*2.32*exp(-r*r*.174);
     n.x+=pit.z*.34*exp(-2.46*(r-3.65)*(r-3.65));
   }
   return n;
 }
`.replace('WAVES',wind.map(([u,v,w,r])=>`
   {
    vec2 k=vec2(${u},${v});
    float a=dot(k,p)+clock*(${w}),h=sin(a);
    n+=${r}*vec3(h+.24*(h*h-.5),k*cos(a)*(1.+.48*h));
   }
`).join(''))
export function ocean(){
 const frame={swell:{value:new T.Vector4(0,0,0,0)},rolls:{value:[new T.Vector3(),new T.Vector3()]},pit:{value:new T.Vector3()},s:{value:0},clock:{value:0},windScale:{value:1}}
 const mat=new T.ShaderMaterial({
   uniforms:{...frame,ship:{value:0},drift:{value:0},width:{value:1},moon:{value:.56},tide:{value:0},flow:{value:0},idle:{value:0}},
   vertexShader:surface+`
   varying vec3 wp;
   varying vec2 slope;
   varying vec2 crest;
   void main(){
     vec4 p=modelMatrix*vec4(position,1.);
     vec3 d=lift(p.xz);p.y=d.x;slope=d.yz;
     crest=vec2(${wind.slice(-2).map(([u,v,w])=>'sin(dot(vec2('+u+','+v+'),p.xz-vec2(0.,s))+clock*('+w+'))').join(',')});
     wp=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;
   }`,
   fragmentShader:ridge+`
   varying vec3 wp;
   varying vec2 slope;
   varying vec2 crest;
   uniform vec3 rolls[2];
   uniform float s,clock,ship,drift,width,moon,idle,flow,tide,windScale;
   float h(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
   void main(){
     float z=wp.z,u=wp.x,v=z-s,t=clock;
     float depth=max(0.,-z);
     float nearWater=1.-smoothstep(7.,48.,depth);
     float chop=sin(.94*u+.73*v-2.31*t)+.68*sin(1.85*u-1.33*v+t*2.6);
     vec2 grain=vec2(u+.19*chop,v+.13*chop+.48*wp.y);
     float fine=h(floor(grain*vec2(3.,11.)));
     float fleck=h(floor(grain*vec2(17.,24.)));
     float rib=sin(grain.y*4.15+1.4*sin(grain.x*.93+v*.72)+.43*u-t*4.5);
     float shortSlope=sin(2.7*u-3.34*v+5.32*t+.68*chop);
     float tilt=slope.y+.063*rib+.043*shortSlope;
     float lane=gl_FragCoord.x/width-moon;
     float spread=.022+.059*nearWater+.028*windScale;
     float scatter=clamp(1.-abs(lane+slope.x*.25+.024*chop)/spread,0.,1.);
     float light=scatter*(.32+.68*smoothstep(2.,17.,depth));
     float ink=0.;
     // Thin broken rims on the capillary waves, longer lines at grazing angles.
     float facet=tilt+.065*fine;
     float lit=clamp(1.-abs(facet+.024)/(.095+.10*light),0.,1.);
     if(lit*light*1.7+fine*.42>.72 && fleck>.12)ink=1.;
     float back=smoothstep(.044,.36,-tilt);
     float line=abs(rib-.62+.21*shortSlope);
     if(line<.063+.11*back && fine>.84-.39*back && fleck>.25 && nearWater>.07)ink=1.;
     if(wp.y>.29*windScale&&tilt<.025&&tilt>-.015-.03*fine&&fleck>.39&&chop>-.1 && z<1.)ink=1.;
     // The same long swells push the hull. Streaks of white water slide
     // across the course before the crest reaches the oars.
     if(z<3.&&z> -31.){
       float cresting=max(crest.x,crest.y-.016)+.023*chop;
       float cap=smoothstep(.946,1.015,cresting)*smoothstep(.05,.41,wp.y);
       if(cap*(.61+.36*rib+.24*fine)*(.68+.42*windScale)>.59&&fleck>.38)ink=1.;
     }
     // The comb breaks unevenly. Threads of foam slip over its face
     // while shredded patches and bubbles remain in its wake.
     for(int i=0;i<2;i++){
       vec3 roll=rolls[i];
       if(roll.z<=.02)continue;
       float front=z-roll.x-roll.y*u;
       float f=front-.15*chop-.08*rib-.07*sin(7.*u-5.*t);
       float band=.36+.095*roll.z;
       float fade=smoothstep(.06,1.1,roll.z)*(1.-smoothstep(${shelter}-1.28,${shelter},sign(roll.y)*u));
       float ribbon=sin(u*3.81+2.01*chop+.7*f)+.23*sin(18.*u-2.*t);
       float curl=smoothstep(-.22,1.05,ribbon);
       float fall=smoothstep(-.6,.2,f)*(1.-smoothstep(band,band+1.6*curl+.15,f));
       float mist=.48*(1.-smoothstep(.1,3.,-f))*step(f,.1);
       float foam=max(fall,mist);
       if(abs(f-.07)<.096*fade||foam*(.48+.38*fine+.27*rib)*fade>fleck+.06)ink=1.;
       if(f>.65&&f<2.43&&abs(ribbon-.72)<.17&&fleck>.6&&fine*fade>.34)ink=1.;
     }
     if(swell.y>.02){
       float a=z-ridgeZ(u);
       // Foam outlines the convexity of the shoulder. Long broken
       // contours cling to the water, with spindrift only at the lip.
       float rise=smoothstep(.45,4.4,swell.y);
       float roll=sin(.89*u+1.2*swell.w+.24*a);
       float eddy=sin(2.7*u+1.7*roll+.83*a+.29*chop);
       float lip=a+.16*rib+.29*chop+.28*roll+.19*eddy;
       float broken=smoothstep(-.69,1.18,roll+.54*eddy+.41*fine);
       float cap=1.-smoothstep(.055,.35+1.02*broken,abs(lip-.16));
       float suds=(1.-smoothstep(.1,3.4,abs(lip-.41)))*broken;
       float lace=sin(3.28*lip+.54*roll+.32*eddy+.26*u+.18*shortSlope);
       float thread=1.-smoothstep(.035,.18+.16*broken,abs(lace-.29));
       float face=(1.-smoothstep(2.2,10.,abs(a)))*thread;
       float dissolve=1.-.71*smoothstep(1.1,6.8,z);
       if(fleck<rise*dissolve*(cap*.94+suds*(.21+.15*rib+.12*lace)+face*(.18+.28*broken)))ink=1.;
     }
     if(abs(flow)>.3&&z< -2.&&z> -28.){
       vec2 streak=vec2((u-tide*3.1)*.43,grain.y*.98);
       if(h(floor(streak))>.8 && fract(streak.y)<.067 && fract(streak.x)<.62*abs(flow))ink=1.;
     }
     float b=abs(u-ship+drift*.103*max(-.42,z)),aft=z+1.4;
     float r=b-(.43+aft*.281+.055*chop);
     if(aft>0.&&aft<8.&&idle<.1){
       float w=.076+.014*aft;
       if(abs(r)<w*(.75+.62*fine)&&fleck>.055+.086*aft+.33*idle)ink=1.;
       if(abs(r+.31)<.075&&aft>2.2&&fleck>.4+.045*aft+.41*idle)ink=1.;
       if(r>0.&&r<1.25&&abs(sin(9.*r+1.52*aft+1.18*chop))<.22&&fleck>.56+.039*aft)ink=1.;
     }
     if(z>1.82&&b<.13+.062*z&&fleck>.52+.074*z+.35*idle)ink=1.;
     if(idle>.5&&z>1.){
       float l=sin(.53*u+v*4.6+1.2*chop-t*3.2);
       ink=(abs(l)<.043 && rib>.39 && fine>.37 && fleck>.28)?1.:0.;
     }
     if(b<.8&&abs(z)<1.77)ink=0.;
     // Subpixel waves past the navigable lane resolve as horizontal glints,
     // rather than a field of glitter that swims as the camera travels.
     if(depth>32.){
       vec2 cell=floor(gl_FragCoord.xy*vec2(.28,1.));
       float haze=smoothstep(32.,84.,depth);
       float band=h(cell+floor(t*.9)*.01);
       float beam=abs(lane+.012*sin(cell.y*3.3+t));
       float distant=step(.91,band)*step(beam,.054);
       if(beam<.017+.015*band&&sin(cell.y*4.5+t*1.6)>.1)distant=1.;
       if(h(floor(gl_FragCoord.xy))<haze)ink=distant;
     }
     gl_FragColor=vec4(vec3(ink),1.);
   }`
 })
 // Spend the vertex budget near the ship, with a sparser mesh at the horizon.
 const grid=new T.PlaneGeometry(2,2,152,182)
 const p=grid.attributes.position
 for(let i=0;i<p.count;i++){
   // Spend the last few rows at sea level, right up to the vanishing line.
   // A short plane leaves an empty band when the camera rises over a wave.
   const v=(p.getY(i)+1)*.5,depth=44*v+69*v**5+1430*v**17
   p.setXYZ(i,p.getX(i)*(14+depth*.60+depth*.72*v**9),0,10-depth)
 }
 const sea=new T.Mesh(grid,mat)
 sea.frustumCulled=false
 return {sea,frame}
}

// Waterline marks belong to the object and are depth tested against the
// whole scene. Each silhouette breaks the moon path in its own way.
export function disturbance(kind,frame){
 const name={arm:'LASH',beach:'BEACH',breakup:'WRECKAGE',island:'SHOAL',maelstrom:'MAEL',song:'CALL',ship:'HULK',shark:'FIN',pursuit:'FIN',wreck:'HULK',reef:'SHOAL'}[kind]
 const m=new T.ShaderMaterial({
   defines:{[name]:1},
   uniforms:{...frame,age:{value:0},strength:{value:0},side:{value:0},gap:{value:0}},
   vertexShader:surface+'varying vec2 loc;void main(){loc=position.xy;vec4 p=modelMatrix*vec4(position,1.);p.y+=lift(p.xz).x+.045;gl_Position=projectionMatrix*viewMatrix*p;}',
   fragmentShader:`
   varying vec2 loc;
   uniform float age,strength,side,gap;
   float h(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
   void main(){
    vec2 p=loc;
    float t=age;
    float fleck=h(floor(vec2(p.x*12.,p.y*20.-t*2.)));
    float glint=h(floor(vec2(p.x*2.+sin(p.y*9.+t),p.y*15.-t)));
    float f=0.,shade=0.;
    #ifdef LASH
       float x=p.x*side, y=-p.y;
       float r=length(vec2((x+6.3)*.84,y))+.15*sin(x*4.+y*5.-t*2.)+.12*glint;
       float edge=abs(y-.54*x+.13*glint);
       float crest=abs(fract(r*.46-t*.84)-.5);
       shade=1.-smoothstep(.95,2.85,r);
       if(r<min(4.6,1.1+t*4.7)&&crest<.104&&fleck>.16+.118*r)f=1.;
       if(abs(r-1.34)<.21+.41*glint&&fleck>.25)f=1.;
       if(x>-8.6&&x<mix(-6.6,2.85,gap)){
          float ridge=abs(edge-1.22-.24*sin(4.*x+t*8.));
          if(ridge<.21+.31*glint&&fleck>.26+.64*ridge)f=1.;
       }
    #endif
    #ifdef WRECKAGE
       fleck=h(floor(p*vec2(29.,44.)));
       float r=length(p*vec2(1.,.83))+.12*sin(7.*p.x+t)+.14*glint;
       float froth=0.;
       for(int i=0;i<3;i++){
         float dt=t-.48*float(i);
         if(dt<0.)continue;
         float crest=.54+dt*(3.-.48*dt);
         float band=abs(r-crest+.14*cos(3.*p.y+2.*p.x+dt));
         froth=max(froth,(1.-smoothstep(.04,.27+.16*dt,band))*(1.-smoothstep(.36,1.83,dt)));
       }
       shade=(1.-smoothstep(1.1,3.6,r))*(1.-smoothstep(1.62,2.8,t));
       if(fleck<.57*froth||glint<.26*shade&&fleck<.37)f=1.;
    #endif
    #ifdef CALL
       float r=length(p);
       if(r>13.)discard;
       float u=mod(r+.091*sin(3.*p.y+t)-t*3.85,2.7);
       if(r>2.0&&r<min(13.,2.+t*5.7)&&u<.123&&fleck>.24+r*.046+(1.-strength))f=1.;
       if(r<2.5&&fleck>.73&&r>1.57)f=1.;
    #endif
    #ifdef MAEL
       float r=length(p)/max(1.,gap),a=atan(p.y,p.x+.0001);
       float drift=a*side+t*1.12;
       r+=.17*sin(2.*drift+1.76*r)+.09*sin(5.*drift+3.2*r);
       if(r>4.74)discard;
       float curl=9.4*log(1.+max(0.,r))+3.*drift+.32*sin(6.*a+1.5*t);
       float streak=sin(curl)+.17*sin(18.*a+7.*r+t*12.)+.31*(glint-.5);
       shade=1.-smoothstep(1.4,4.33,r);
       float lip=abs(r-1.8+.17*cos(3.*drift+1.1*t));
       if(lip<.19&&fleck>.12)f=1.;
       if(r>.72&&streak>.26+.45*smoothstep(1.,4.,r)&&fleck>.13+.64*smoothstep(1.,4.7,r))f=1.;
       if(r<.9&&r>.73&&glint>.53)f=1.;
    #endif
    #if defined(FIN) || defined(HULK)
       float u=p.x*side;
       float z=abs(p.y+.09*sin(4.*u+5.32*t));
       float v=length(vec2(u*.53,p.y*1.4));
       shade=1.-smoothstep(.68,1.8,v);
       #ifdef FIN
         float distanceAft=1.61-u;
         float y=sqrt(max(0.,distanceAft))*(.61+.19*gap);
         if(distanceAft>0.&&distanceAft<min(6.5,.67+t*4.)&&
            abs(y-z)<.17+.21*glint+.08*gap&&fleck>.27+.085*distanceAft-.16*gap)f=1.;
         if(u<-.2&&u>-3.3&&z<.35&&fleck>.68&&glint>.37)f=1.;
       #else
         // Reflected arcs of wash around a stationary hull and a broken bow.
         float wash=v+.12*sin(4.*p.y+t*2.6)+.08*glint;
         float surge=sin(wash*8.2-t*4.+.7*sin(3.7*u-t));
         if(wash>.66&&wash<1.48&&glint>.18&&fleck>.43-.23*surge)f=1.;
         if(wash>1.45&&wash<2.1&&surge>.84&&fleck>.58)f=1.;
       #endif
       if(z<1.44&&z>.57&&abs(u)<1.61&&glint>.85&&fleck>.64)f=1.;
    #endif
    #ifdef BEACH
       float a=-p.y-min(.037*p.x*p.x,2.78);
       if(a<-.16||a>4.9)discard;
       float curl=sin(p.x*1.3+t*.86)+.44*sin(p.x*3.77-t*1.63);
       float trough=a+.14*curl+.12*glint;
       float edge=abs(trough-.87-.51*sin(t*1.41+.31*curl));
       float line=fract((trough+t*.91)*.51);
       if(edge<.21&&fleck>.12+.9*edge)f=1.;
       if(edge<.44&&glint>.44&&fleck>.63)f=1.;
       if(line<.11&&fleck>.24+.148*a&&glint>.19)f=1.;
    #endif
    #ifdef SHOAL
       float r=length(vec2(p.x*.82,p.y*1.06));
       r+=.14*sin(3.*p.x+2.*p.y+t*3.2)+.09*glint;
       shade=1.-smoothstep(1.15,2.28,r);
       float tide=1.34+.23*sin(t*4.+p.x*1.5);
       if(abs(r-tide)<.38&&fleck>.27&&glint>.26)f=1.;
       if(r>tide&&r<tide+.69&&glint>.76&&fleck>.56)f=1.;
    #endif
    if(fleck>strength||max(f,shade)<.03)discard;
    if(f<.5&&glint>shade)discard;
    gl_FragColor=vec4(vec3(f),1.);
   }`
 })
 const span=kind==='song'?26:kind==='arm'?20:kind==='maelstrom'?19:14
 const mesh=new T.Mesh(new T.PlaneGeometry(span,kind==='song'?26:kind==='maelstrom'?19:11,Math.round(span*3),kind==='song'||kind==='maelstrom'?64:30),m);mesh.rotation.x=-Math.PI/2;return mesh
}
