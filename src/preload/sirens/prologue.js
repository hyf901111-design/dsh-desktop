import { rigging } from './rigging.js'

// One 360 × 640 cell per chapter, on the same pixel grid as the cave story.
const width=360,height=640
const descriptions=[
  'Odysseus climbs the gangplank as a sailor reaches down to help.',
  'Three oarsmen press wax into their ears beside a jar of honeycomb.',
  'Two sailors pull the ropes tight across the captain’s breastplate.'
]

export function prologue(art,source){
  const frame=document.createElement('canvas')
  frame.width=width
  frame.height=height
  frame.id='story'
  frame.hidden=true
  frame.setAttribute('role','img')
  frame.style.objectFit='contain'
  frame.style.background='#000'
  art.append(frame)
  const pen=frame.getContext('2d')
  const atlas=new Image()
  let page=0,last=-1,animate
  atlas.onload=()=>{if(page)draw(page,0,true)}
  atlas.src=source

  // Small, separate loops for the crests, a distant gull and reflected light.
  // The water patches stay between the figures, never across their silhouettes.
  function swell(left,top,right,bottom,time){
    const span=right-left
    for(let i=0;i<Math.ceil(span*(bottom-top)/185);i++){
      const phase=i*17.3+time*2.3
      const length=Math.round(4+4*Math.sin(phase))
      if(length<2)continue
      const x=left+Math.floor((i*47+time*5+9*Math.sin(i*11.6)+span)%(span-11))
      const y=top+Math.floor((i*23.5)%(bottom-top))+Math.round(Math.sin(phase*.6))
      pen.fillStyle='#000'
      pen.fillRect(x,y+1,length+2,1)
      pen.fillStyle='#fff'
      pen.fillRect(x,y,length,1)
      pen.fillRect(x+length+1,y-1,2,1)
    }
  }
  function glint(x,y,age){
    const size=Math.round(4*Math.sin(Math.PI*age/.58))
    if(age<0||age>.58||size<1)return
    pen.fillStyle='#fff'
    pen.fillRect(x-size,y,2*size+1,1)
    pen.fillRect(x,y-size,1,2*size+1)
  }
  function draw(number,seconds,still){
    const tick=still?-2:Math.floor(seconds*16)
    if(page===number&&last===tick)return
    if(page!==number){
      frame.getAnimations().forEach(a=>a.cancel())
      page=number
      animate=undefined
      frame.setAttribute('aria-label',descriptions[page-1])
      frame.hidden=false
    }
    if(!atlas.naturalWidth)return
    last=tick
    if(!animate||still)pen.drawImage(atlas,(page-1)*width,0,width,height,0,0,width,height)
    if(still)return
    animate??=rigging(pen,page)
    const time=tick/16
    animate(time)
    if(page===1){
      swell(2,395,43,512,time)
      swell(255,553,359,638,time)
      glint(175,354,time%3.6-1.2)
    }else if(page===2){
      swell(45,258,352,300,time)
      const x=184+Math.floor(time*16),y=143+Math.round(6*Math.sin(time*1.25))
      pen.fillStyle='#fff'
      for(const side of [-1,1])for(let i=0;i<10;i++){
        const lift=Math.round(Math.sin(i*.23)*3+Math.sin(time*5)*i*.33)
        pen.fillRect(x+side*i,y-lift,1,2)
      }
      glint(284,529,time%3-.7)
    }else{
      swell(46,347,140,408,time)
      swell(235,350,313,416,time)
      glint(192,293,time%3.5-1.3)
    }
  }
  return {
    draw,
    hide(dissolve){
      if(page&&dissolve){
        const fade=frame.animate([{opacity:1},{opacity:0}],{duration:260,easing:'ease-out'})
        fade.onfinish=()=>{if(!page)frame.hidden=true}
      }else frame.hidden=true
      page=0;last=-1;animate=undefined
    },
    dispose(){atlas.onload=null;frame.remove()}
  }
}
