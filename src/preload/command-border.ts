// Sample the rounded edge at half-pixel intervals. Distances are in CSS pixels,
// so a streak travels at the same speed on the straight edges and corners.
export function commandEdge(width: number, height: number) {
  const inset = 1.1, radius = Math.min(18,width/2,height/2) - inset
  const side = width-2*(inset+radius), upright = height-2*(inset+radius)
  const length = 2*(side+upright+Math.PI*radius)
  const points: Array<{x:number; y:number}> = []
  const count = Math.ceil(2*length)
  const corner = Math.PI*radius/2
  for (let i=0;i<count;i++) {
    const distance = i*length/count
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
  return {at,length,origin:-(corner+upright/2)}
}

export function createCommandBorder(canvas: HTMLCanvasElement) {
  const win = canvas.ownerDocument.defaultView!
  const reduced = win.matchMedia('(prefers-reduced-motion:reduce)')
  const dark = win.matchMedia('(prefers-color-scheme:dark)')
  let edge: ReturnType<typeof commandEdge> | undefined
  let frame = 0, phase = 0, last = 0, width = 0, height = 0, scale = 0
  let start: number | undefined, end: number | undefined
  let listening = false
  function stop() {
    if (frame) win.cancelAnimationFrame(frame)
    frame = last = 0
    start = end = undefined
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
    const {at,length,origin} = edge
    const age = start===undefined ? 0 : Math.max(0,now-start)
    const dt = last ? Math.min(60,now-last) : 0
    last = now
    ctx.clearRect(0,0,width,height)
    const bright = dark.matches
    ctx.strokeStyle = ctx.fillStyle = bright ? '#eff7ff' : '#47597a'
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.globalCompositeOperation = bright ? 'lighter' : 'source-over'
    function streak(head:number, direction:number, tail:number, strength:number) {
      if (!ctx) return
      const tip = at(head)
      // Wide diffused tail under a fine, tapering highlight.
      for (const [size,opacity] of [[6,.065],[3,.14],[1.4,.62]] as const) {
        ctx.lineWidth = size
        for (let i=0;i<10;i++) {
          const from = tail*i/10, to = tail*(i+1)/10
          const p = at(head-direction*from)
          ctx.beginPath()
          ctx.moveTo(p.x,p.y)
          for (let d=from+1;d<to+1;d++) {
            const q = at(head-direction*Math.min(to,d))
            ctx.lineTo(q.x,q.y)
          }
          ctx.globalAlpha = strength*opacity*(1-i/10)**1.6
          ctx.stroke()
        }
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
    if (start!==undefined) {
      // On activation a single pulse splits, meets on the opposite edge and fades.
      const t = Math.min(1,age/800)
      const travel = length/2 * (1-(1-t)**1.55)
      const alpha = Math.min(1,age/75)*Math.max(0,1-Math.max(0,age-760)/260)**2
      if (age>=1020) return stop()
      ctx.globalAlpha = .23*alpha*Math.exp(-age/260)
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.roundRect(1,1,width-2,height-2,17)
      ctx.stroke()
      for (const sign of [1,-1]) streak(origin+sign*travel,sign,Math.min(92,travel),alpha)
    } else {
      const fade = end===undefined ? 1 : Math.max(0,1-(now-end)/180)
      if (!fade) return stop()
      phase = (phase+dt/2750)%1
      streak(origin+phase*length,1,110,.86*fade)
    }
    canvas.hidden = false
    schedule()
  }
  return {
    appear() {
      if (listening || reduced.matches) return
      start = win.performance.now()
      schedule()
    },
    voice(active:boolean) {
      if (active===listening) return
      listening = active
      if (active) {
        start = end = undefined
        phase = 0
      } else end = win.performance.now()
      schedule()
    },
    dispose:stop
  }
}
