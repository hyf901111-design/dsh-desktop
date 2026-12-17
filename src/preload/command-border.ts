// Sample the rounded edge at half-pixel intervals. Distances are in CSS pixels,
// so a streak travels at the same speed on the straight edges and corners.
export function commandEdge(width: number, height: number) {
  const inset = 1.1, radius = Math.min(18,width/2,height/2) - inset
  const side = width-2*(inset+radius), upright = height-2*(inset+radius)
  const length = 2*(side+upright+Math.PI*radius)
  const points: Array<{x:number; y:number}> = []
  const count = 4*Math.ceil(length/2)
  const corner = Math.PI*radius/2
  for (let i=0;i<count;i++) {
    const distance = (side/2 + i*length/count) % length
    const opposite = distance >= length/2
    const d = distance % (length/2)
    let x = inset+radius+d, y = inset
    if (d>side) {
      const vertical = Math.min(upright,Math.max(0,d-side-corner))
      const angle = (d-side-vertical)/radius - Math.PI/2
      x = width-inset-radius+radius*Math.cos(angle)
      y = inset+radius+radius*Math.sin(angle)+vertical
    }
    points.push(opposite ? {x:width-x,y:height-y} : {x,y})
  }
  const at = (distance:number) => points[((Math.round(distance*count/length)%count)+count)%count]!
  return {at,length}
}

export function createCommandBorder(canvas: HTMLCanvasElement) {
  const win = canvas.ownerDocument.defaultView!
  const reduced = win.matchMedia('(prefers-reduced-motion:reduce)')
  const dark = win.matchMedia('(prefers-color-scheme:dark)')
  let edge: ReturnType<typeof commandEdge> | undefined
  let frame = 0, width = 0, height = 0, scale = 0
  let start = 0
  function stop() {
    if (frame) win.cancelAnimationFrame(frame)
    frame = 0
    canvas.hidden = true
  }
  function schedule() {
    if (!frame && !reduced.matches) frame = win.requestAnimationFrame(draw)
  }
  function draw(now: number) {
    frame = 0
    if (reduced.matches || !canvas.isConnected) return stop()
    const ctx = canvas.getContext('2d')
    if (!ctx) return stop()
    const w = win.innerWidth, h = win.innerHeight
    if (!edge || w!==width || h!==height || win.devicePixelRatio!==scale) {
      width = w; height = h; scale = win.devicePixelRatio
      canvas.width = Math.round(width*scale)
      canvas.height = Math.round(height*scale)
      ctx.setTransform(scale,0,0,scale,0,0)
      edge = commandEdge(width,height)
    }
    const {at,length} = edge
    const age = Math.max(0,now-start)
    if (age>=1020) return stop()
    ctx.clearRect(0,0,width,height)
    const bright = dark.matches
    const color = bright ? '#eff7ff' : '#47597a'
    ctx.fillStyle = color
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.globalCompositeOperation = bright ? 'lighter' : 'source-over'
    function streak(head:number, direction:number, tail:number, strength:number) {
      if (!ctx) return
      const tip = at(head)
      // One continuous path per trail. Map distance to angle so the fade
      // follows the rounded corners without overlapping segment caps.
      const cx = width/2, cy = height/2
      const gradient = ctx.createConicGradient(direction > 0 ? -Math.PI : 0,cx,cy)
      for (let i=0;i<=24;i++) {
        const t = i/24
        const p = at(head-direction*tail*t)
        const angle = Math.atan2(p.y-cy,direction*(p.x-cx))
        const alpha = Math.round(255*(1-t)**1.6).toString(16).padStart(2,'0')
        gradient.addColorStop(.5+direction*angle/(2*Math.PI),color+alpha)
      }
      ctx.strokeStyle = gradient
      ctx.beginPath()
      ctx.moveTo(tip.x,tip.y)
      for (let d=1;d<=Math.ceil(tail);d++) {
        const p = at(head-direction*Math.min(tail,d))
        ctx.lineTo(p.x,p.y)
      }
      for (const [size,opacity] of [[6,.065],[3,.14],[1.4,.62]] as const) {
        ctx.lineWidth = size
        ctx.globalAlpha = strength*opacity
        ctx.stroke()
      }
      const halo = ctx.createRadialGradient(tip.x,tip.y,0,tip.x,tip.y,10)
      halo.addColorStop(0,bright?'#c3dfffba':'#4a609077')
      halo.addColorStop(1,bright?'#91baff00':'#61719800')
      ctx.save()
      ctx.globalAlpha = strength
      ctx.fillStyle = halo
      ctx.fillRect(tip.x-10,tip.y-10,20,20)
      ctx.restore()
      const size = 3.8 + .8*Math.cos(now/85)
      ctx.globalAlpha = strength
      ctx.beginPath()
      ctx.moveTo(tip.x-size,tip.y)
      ctx.quadraticCurveTo(tip.x,tip.y,tip.x,tip.y-size)
      ctx.quadraticCurveTo(tip.x,tip.y,tip.x+size,tip.y)
      ctx.quadraticCurveTo(tip.x,tip.y,tip.x,tip.y+size)
      ctx.quadraticCurveTo(tip.x,tip.y,tip.x-size,tip.y)
      ctx.fill()
    }
    // Split at the top center and fade together at the bottom center.
    const t = Math.min(1,age/800)
    const travel = length/2 * (1-(1-t)**1.55)
    const alpha = Math.min(1,age/75)*Math.max(0,1-Math.max(0,age-760)/260)**2
    for (const sign of [1,-1]) streak(sign*travel,sign,Math.min(92,travel),alpha)
    canvas.hidden = false
    schedule()
  }
  return {
    appear() {
      if (reduced.matches) return
      start = win.performance.now()
      schedule()
    },
    stop
  }
}
