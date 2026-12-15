import { drawCoffer } from './coffer'
import { loadArt, render } from './draw'
import { CaveGame, curtain, smooth, step } from './game'
import { invertInk } from './pixels'

// Silent preview driven by the game simulation, with no account or reward requests.
export function previewCave(canvas: HTMLCanvasElement) {
  const doc = canvas.ownerDocument
  const win = doc.defaultView!
  const motion = win.matchMedia('(prefers-reduced-motion: reduce)')
  const ctx = canvas.getContext('2d')!
  const art = loadArt()
  const start = () => {
    const game = new CaveGame(false, undefined, () => 0.5)
    game.resize(canvas.width, canvas.height)
    game.enter(false)
    return game
  }
  let game = start()
  let last = 0, frame = 0, debt = 0
  let ready = false, disposed = false
  const chestAt = 3.8
  function tick() {
    if (game.time >= chestAt + 2.3 || game.scene === 'lost') game = start()
    let dx = 0
    if (game.scene === 'sleep') {
      const { x, y, size } = game.sleeper
      game.aim = { x: x + size * 0.7, y: y + size * 0.21 }
      if (game.age > 0.35 && !game.shots && !game.charging) game.pull()
      if (game.age >= 1.24 && game.charging) game.release()
    } else if (game.scene === 'fight') {
      dx = game.time < 1.4 ? 1 : game.time < 3 ? -1 : 0
      game.aim = game.eye
      if (!game.shot && !game.cooldown && !game.charging) game.pull()
      if (game.charge === 1) game.release()
    }
    game.tick(step, dx)
  }
  function paint() {
    const chest = game.time - chestAt
    if (chest < 0) {
      render(ctx, game, art, motion.matches)
    } else {
      ctx.save()
      const scale = canvas.width / 168
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.setTransform(scale, 0, 0, scale, 0, (canvas.height - 88 * scale) / 2)
      drawCoffer(ctx, 3, chest - 0.45)
      ctx.restore()
    }
    if (doc.body.hasAttribute('data-ds-dark-theme')) invertInk(ctx)
    const shade = Math.max(curtain(game.scene, game.age, motion.matches),
      1 - smooth(0, 0.22, Math.abs(chest)), smooth(2, 2.3, chest))
    canvas.style.opacity = String(1 - shade)
  }
  function animate(now: number) {
    frame = win.requestAnimationFrame(animate)
    if (now - last < 1000 / 30) return
    debt += Math.min(0.1, (now - last) / 1000)
    last = now
    while (debt >= step) {
      tick()
      debt -= step
    }
    paint()
  }
  function refresh() {
    win.cancelAnimationFrame(frame)
    if (!ready || disposed || doc.hidden) return
    if (motion.matches) game = start()
    paint()
    last = win.performance.now()
    if (!motion.matches) frame = win.requestAnimationFrame(animate)
  }
  void Promise.all(art.map(image => image.decode())).then(() => {
    ready = true
    refresh()
  }).catch(error => console.warn('[desktop] could not load the game preview', error))
  motion.addEventListener('change', refresh)
  doc.addEventListener('visibilitychange', refresh)
  return {
    refresh,
    dispose() {
      disposed = true
      win.cancelAnimationFrame(frame)
      motion.removeEventListener('change', refresh)
      doc.removeEventListener('visibilitychange', refresh)
    }
  }
}
