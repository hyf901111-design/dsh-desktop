// Coordinates are native plate pixels. All moving parts are drawn with the
// same two inks as the stills. Stable grain keeps the rest of the plate quiet.
const {abs,cos,sin,floor,round,hypot,PI}=Math
const paper=0xff000000,ink=0xffffffff
function grain(x,y){
  const k=Math.imul(x+571*y,0x45d9f3b)
  return (Math.imul(k^(k>>>16),0x45d9f3b)>>>24)/256
}
function ramp(t){
  const x=Math.max(0,Math.min(1,t))
  return x*x*(3-2*x)
}
function edge(points,x){
  for(let i=1;i<points.length;i++){
    const [b,v]=points[i],[a,u]=points[i-1]
    if(x<=b)return u+(v-u)*(x-a)/(b-a)
  }
  return points.at(-1)[1]
}

export function rigging(pen,page){
  const pixels=pen.getImageData(0,0,360,640)
  const data=new Uint32Array(pixels.data.buffer)
  const source=data.slice()
  const dot=(x,y,level=1)=>{
    x=round(x);y=round(y)
    if(x>=0&&x<360)data[y*360+x]=level>grain(x,y)?ink:paper
  }
  function stroke(ax,ay,bx,by,radius,level=1,end=radius){
    const count=Math.ceil(hypot(bx-ax,by-ay)*1.25)||1
    for(let i=0;i<=count;i++){
      const t=i/count,x=round(ax+(bx-ax)*t),y=round(ay+(by-ay)*t)
      const r=radius+(end-radius)*t
      for(let v=-floor(r);v<=r;v++){
        const w=floor(Math.sqrt(r*r-v*v))
        for(let u=-w;u<=w;u++)dot(x+u,y+v,level)
      }
    }
  }

  // The yard stays fast. A wave travels along the loose foot of each sail.
  // Bright ridges and the shaded return of each fold follow its inclination.
  const canvas=[]
  function foot(profile,lines){
    const start=profile[0][0],end=profile.at(-1)[0]
    for(let x=start;x<=end;x++){
      const hem=round(edge(profile,x))
      const loose=Math.min(1,(x-start)/17,(end-x)/19)
      const depth=round(27*loose)
      if(!depth)continue
      let density=0
      for(let u=-2;u<=2;u++)for(let j=4;j<21;j++)density+=+(source[(hem-j)*360+x+u]===ink)/85
      canvas.push({x,hem,depth,loose,density})
      for(let y=Math.max(0,hem-depth);y<=hem+4;y++)dot(x,y,0)
    }
    for(const [x,y,dx] of lines)stroke(x-32*dx,y-32,x+6*dx,y+6,1,.88)
  }
  if(page===1){
    foot([[138,241],[143,277],[156,301],[169,273],[199,254],[224,241],[258,229],[299,219]],
      [[214,246,-.42],[231,241,-.49],[259,231,-.48]])
  }else if(page===2){
    foot([[0,222],[22,213],[58,184],[98,168],[128,143],[159,98],[175,49],[183,0]],[[36,204,-.62],[54,188,-.43]])
  }else{
    foot([[0,214],[13,261],[34,239],[89,214],[119,207],[166,195]],
      [[57,230,-.39],[68,225,-.39],[90,214,-.39]])
    foot([[209,191],[236,188],[257,199],[283,197],[318,185],[342,163],[359,158]],
      [[292,194,.32],[302,192,.34],[314,188,.34]])
  }
  function sail(time){
    for(const {x,hem,depth,loose,density} of canvas){
      const phase=.044*x+3.8*time
      const rise=loose*(7*sin(phase)+2*sin(phase*1.9)+3*cos(.018*x+2.1*time))
      const end=hem+round(rise)
      const slope=cos(phase)*.31+cos(1.9*phase)*.17
      for(let y=Math.max(0,hem-depth);y<=end;y++){
        const q=(y-hem+depth)/(depth+rise)
        if(q<.36&&grain(x,y+150)>q/.36){data[y*360+x]=source[y*360+x];continue}
        const fold=sin(.22*x+.11*y+q*slope*3)
        const tone=density+.15*fold+.23*slope*q+.11*q
        dot(x,y,y===end?.86:y===end-2?.08:tone)
      }
    }
  }

  // A cloak made of three overlapping folds. Gravity tensions the shoulder,
  // while a gust takes longer to reach each successive free tip.
  const cloth=[
    [[195,372],[169,377],[137,394],[114,409],[84,412],[63,431],[48,450]],
    [[195,372],[175,390],[144,413],[117,433],[78,443],[65,460],[45,481]],
    [[195,372],[181,397],[163,426],[135,450],[114,471],[99,482],[82,507]],
    [[195,372],[190,398],[176,434],[157,461],[145,481],[129,493],[115,500]]
  ]
  if(page===1){
    // Leave the quay, bow and tunic in place behind the loose cloth.
    for(let x=44;x<=181;x++){
      const top=edge([[44,433],[61,430],[77,410],[109,409],[134,391],[181,380]],x)
      const bottom=edge([[44,474],[80,479],[91,506],[126,505],[145,492],[166,461],[181,427]],x)
      for(let y=round(top);y<=bottom;y++){
        const foam=.53+.26*cos(y*.53+x*.09)+.15*sin(y*1.4+x*.34)
        const hull=y<435+x*.29&&x>=58
        dot(x,y,hull?.92:foam)
      }
    }
  }
  function cloak(time){
    const seams=cloth.map((path,j)=>path.map(([x,y],i)=>{
      const u=i/6,phase=time*4.15-u*5.3-j*.45
      return [x+u*(3.6*cos(phase)+1.6*sin(phase*2)),y+u*(9*sin(phase)+4*cos(time*2.21)+2*sin(phase*1.62))]
    }))
    // The wind catches each fold at a different angle, opening the slits in the hem.
    const lengths=[0,.04,.053,.097,.027,.078,.14,.024,.068,.024,.08,.045,0]
    // Plot from the hem back to the fastening so each ridge overlaps the next.
    for(let j=2;j>=0;j--){
      const a=seams[j],b=seams[j+1]
      for(let k=0;k<6;k++){
        const [ax,ay]=a[k],[bx,by]=b[k]
        const [cx,cy]=a[k+1],[dx,dy]=b[k+1]
        for(let i=0;i<=62;i++){
          const u=i/62,t=(k+u)/6
          const x=ax+(cx-ax)*u,y=ay+(cy-ay)*u
          const w=bx+(dx-bx)*u-x,h=by+(dy-by)*u-y
          const flap=sin(t*6-time*4.15+j*.45)
          for(let m=0;m<=56;m++){
            const f=m/56
            const v=(f+j)*4,q=floor(v)
            if(t>1-lengths[q]*(1-(v-q))-(lengths[q+1]||0)*(v-q))continue
            const ridge=f+.065*cos(6*t+flap)
            const shade=ridge<.06||ridge>.985?.06:.97-.43*Math.max(0,flap)*(1-f)**2
            dot(x+w*f,y+h*f,shade)
          }
        }
      }
    }
  }

  // A tapered forearm with a dark edge, a stippled underside and a narrow
  // highlight. The hand stays at the ear for a beat before the elbow drops.
  function limb(x,y,u,v,r,s){
    stroke(x,y,u,v,r+1,1,s+1)
    stroke(x,y,u,v,r,.13,s)
    stroke(x,y+r*.43,u,v+s*.43,r*.57,.84,s*.57)
    stroke(x,y-r*.42,u,v-s*.42,r*.25,.02,s*.28)
  }
  const rowers=[[86,346,44,405,1],[212,333,174,380,.82],[302,333,283,366,.61]]
  if(page===2)for(const [x,y,ex,ey,k] of rowers){
    // The shirt and upper arm behind the hinge.
    stroke(ex,ey,x-4*k,y+7*k,8*k,.57,5*k)
    stroke(ex,ey,x-4*k,y+7*k,4*k,.24,4*k)
    stroke(x-3*k,y,x+1*k,y+9*k,4*k,.8)
    stroke(x,y,x,y+7*k,2*k,.08)
    limb(ex+9*k,ey-26*k,ex,ey,10*k,7*k)
  }
  function wax(time){
    for(const [i,[x,y,ex,ey,k]] of rowers.entries()){
      const t=(time+2.6-i*.41)%2.6
      const pressure=ramp(t/.69)*(1-ramp((t-1.41)/.8))
      const lift=1-pressure
      const pinch=sin((t-.7)*10)*pressure*k
      const hx=x-14*k*lift,hy=y+18*k*lift+pinch
      const elbowX=ex-5*lift*k,elbowY=ey+8*lift*k
      limb(ex+9*k,ey-26*k,elbowX,elbowY,10*k,7*k)
      limb(elbowX,elbowY,hx-5*k,hy+12*k,7.4*k,4.8*k)
      // Palm and bent fingers, with the thumb supporting the wax plug.
      limb(hx-5*k,hy+11*k,hx-3*k,hy+3*k,5*k,5.8*k)
      for(let j=0;j<3;j++){
        stroke(hx-5*k,hy+(j*3-2)*k,hx+1*k,hy+j*2.8*k,1.6*k,1)
        stroke(hx-5*k,hy+(j*3-2)*k,hx+.5*k,hy+j*2.8*k,.77*k,0)
      }
      stroke(hx-4*k,hy+9*k,hx+1*k,hy+6*k,1.6*k,.21)
      if(pressure<.8)stroke(hx+1,hy,hx+2,hy+1,1.5*k,.9)
    }
  }

  // The feet and hips are planted on deck. Each sailor has a rigid torso
  // sprite pivoting about his belt and two articulated arms on a shared line.
  const hands=[]
  if(page===3){
    for(const side of [1,-1]){
      const mirror=x=>side===1?x:359-x
      const hip=side===1?48:307,belt=side===1?502:511
      const back=side===1?[[422,52],[433,45],[447,45],[455,28],[481,23],[505,25]]:
        [[426,47],[438,39],[450,39],[461,24],[486,19],[514,22]]
      const front=side===1?[[422,68],[435,77],[450,76],[460,76],[492,62],[505,68]]:
        [[426,63],[437,71],[452,73],[471,73],[503,68],[514,68]]
      const torso=[]
      for(let y=back[0][0];y<belt+3;y++){
        for(let u=round(edge(back,y));u<=edge(front,y);u++){
          const x=mirror(u)
          torso.push([x-hip,y-belt,source[y*360+x]])
        }
      }
      // Fill in the sea, rail and deck visible between the moving arms.
      for(let y=back[0][0]-1;y<=belt+1;y++){
        const a=round(edge(back,y))-1
        const b=y>=443&&y<487?119:round(edge(front,y))+1
        for(let u=a;u<=b;u++){
          const x=mirror(u)
          const sky=.46+.24*cos(.69*y+.036*u)+.17*sin(y*.9+u*.14)
          const rail=y<447||y===475||u%24<3
          dot(x,y,y<442?sky:rail?.12:.78)
        }
      }
      // Clear the old length between the captain and the leading fist.
      for(let i=0;i<38;i++){
        const u=117+i,y=round(444-i*1.06)
        for(let dy=-4;dy<=4;dy++)dot(mirror(u),y+dy,.37+.26*cos((y+dy)*.69))
      }
      hands.push({hip,belt,side,torso})
    }
  }
  function haul(time){
    for(const {hip,belt,side,torso} of hands){
      const cycle=(time+(side<0?.12:0))%2.65
      const pull=ramp(cycle/1.15)-ramp((cycle-1.56)/1.09)
      const angle=side*(.075-.17*pull)
      const c=cos(angle),s=sin(angle)
      const ax=180-21*side,ay=393
      const X=u=>ax-side*u
      const Y=u=>ay+1.09*u+6*(1-pull)*sin(PI*u/108)
      const shoulder=hip+side*(18-17*pull),sy=belt-48
      function arm(dist,back){
        const x=X(dist),y=Y(dist)
        const dx=x-shoulder,dy=y-sy,d=hypot(dx,dy)
        // Two equal links. Bend the elbows down as each hand nears the body.
        const offset=Math.sqrt(Math.max(0,31*31-d*d/4))
        const ex=shoulder+dx*.5-side*dy*offset/d
        const ey=sy+dy*.5+side*dx*offset/d
        if(back)stroke(shoulder,sy,ex,ey,6,.82)
        else limb(shoulder,sy,ex,ey,7,5.5)
        limb(ex,ey,x,y,5.5,3.7)
      }
      // Re-grip one hand at a time. The aft hand holds the line until
      // the leading hand has returned, so neither rope springs loose.
      const reach=ramp(cycle/1.15)
      const forward=34+19*(reach-ramp((cycle-1.56)/.58))
      const near=48+19*(reach-ramp((cycle-2.04)/.61))
      arm(forward,true)
      for(const [x,y,color] of torso){
        const u=hip+round(c*x-s*y),v=belt+round(s*x+c*y)
        data[v*360+u]=color
      }
      arm(near,false)
      for(let u=0;u<=100;u++)stroke(X(u),Y(u),X(u),Y(u),2.5,1)
      for(let u=0;u<=100;u++){
        const x=X(u),y=Y(u)
        dot(x,y,0);dot(x,y-1,(u+round(19*pull))%4===0?.9:0)
      }
      for(const dist of [forward,near]){
        const x=X(dist),y=Y(dist)
        stroke(x-2*side,y+1,x+2*side,y-2,4.9,1)
        for(let j=-1;j<=1;j++)stroke(x+(j*2-2)*side,y-j*2-2,x+(j*2+2)*side,y-j*2+1,1,.08)
      }
    }
  }
  const background=data.slice()
  return time=>{
    data.set(background)
    sail(time)
    if(page===1)cloak(time)
    else if(page===2)wax(time)
    else haul(time)
    pen.putImageData(pixels,0,0)
  }
}
