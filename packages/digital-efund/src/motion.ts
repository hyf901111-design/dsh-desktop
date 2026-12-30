import * as T from 'three'
import { windowSeats } from './layout'
import type { Rig } from './sculpt'
import type { Look } from './identity'
import { ramp, type Worker } from './life'

const { sin, cos, PI, max } = Math,
  mix = T.MathUtils.lerp
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const up = v(0, 1, 0),
  direction = v(),
  joint = v(),
  normal = v()
function link(bone: T.Bone, a: T.Vector3, b: T.Vector3) {
  direction.subVectors(b, a)
  bone.position.copy(a)
  bone.scale.set(1, direction.length(), 1)
  bone.quaternion.setFromUnitVectors(up, direction.normalize())
}

// Analytic two-link IK. The pole is forward for a knee, back and out for an
// elbow. Hands stay on the keyboard and feet remain on the floor as hips move.
function solve(upper: T.Bone, lower: T.Bone, a: T.Vector3, b: T.Vector3, pole: T.Vector3, len: number) {
  direction.subVectors(b, a)
  const d = direction.length()
  direction.normalize()
  normal.copy(pole).addScaledVector(direction, -pole.dot(direction)).normalize()
  joint
    .copy(a)
    .lerp(b, 0.5)
    .addScaledVector(normal, Math.sqrt(max(0.0004, len * len - d * d * 0.25)))
  link(upper, a, joint)
  link(lower, joint, b)
}
function small(bone: T.Bone, amount: number) {
  bone.scale.setScalar(Math.max(0.00001, amount))
  if (amount < 0.0001) bone.position.set(0, 0.83, 0)
}
const legPole = v(0, 0, 1)
const ease = (a: number, b: number, d: number, e: number, t: number) => ramp(a, b, t) * (1 - ramp(d, e, t))

export function animate(
  rig: Rig,
  style: Look,
  actor: Worker,
  time: number,
  speaker?: Worker,
  voicing = false,
  food?: T.Group,
  presenter?: Worker,
) {
  const p = actor.pose,
    kind = p.place.kind,
    phase = actor.phase
  const seated = p.seat,
    effort = p.effort
  const bench = kind === 'meeting' && windowSeats.includes(p.place)
  const t = time + phase,
    breathe = sin((1.59 + actor.energy * 0.45) * t),
    gait = p.stride ? p.progress / p.stride.stride : 0
  const meal = p.place.activity === 'dine' ? effort : 0
  const counter = p.place.activity === 'pickup'
  const kiosk = p.place.activity === 'order' ? effort : 0
  const watching = p.place.activity === 'watch' ? effort : 0
  const studying = p.place.activity === 'study'
  const work = kind === 'work' && !meal && !watching && !studying ? effort : 0
  const talk =
    kind === 'meeting' ||
    (!counter && actor.conversing && (kind === 'visit' || kind === 'welcome')) ||
    kind === 'present'
  const speaking =
    voicing ||
    (watching > 0 && speaker === actor) ||
    (talk &&
      (kind === 'meeting' || kind === 'present'
        ? speaker === actor
        : sin(time * 1.6) * (kind === 'visit' ? 1 : -1) > 0.15))
  const dt = Math.min(0.15, max(0, time - actor.lastFrame))
  actor.emphasis = T.MathUtils.damp(actor.emphasis, speaking ? 1 : 0, 8, dt)
  const speech = actor.emphasis * effort
  if (speaking && !actor.talking) actor.speechStart = time
  actor.talking = speaking
  const phrase = time - actor.speechStart
  // In the theater a silent presenter receives attention without being
  // marked as speaking. Real discussion takes priority over the podium.
  const focus = speaker ?? (watching ? presenter : undefined)
  const listen = focus && focus !== actor && (talk || watching) ? focus.index : -1
  if (actor.attention !== listen) {
    actor.attention = listen
    actor.listenerStart = time
  }
  const elapsed = time - actor.listenerStart
  const lag = 0.11 + 0.29 * actor.energy
  const dir = listen >= 0 && focus ? Math.atan2(focus.pose.x - p.x, focus.pose.z - p.z) - p.yaw : 0
  const target = T.MathUtils.clamp(Math.atan2(sin(dir), cos(dir)), -0.88, 0.88)
  // Eyes lead the head. The listener then settles the shoulders toward
  // the speaker. Only a few people acknowledge a given point with a nod.
  if (elapsed > lag || listen < 0) actor.listeningAngle = T.MathUtils.damp(actor.listeningAngle, target, 4.9, dt)
  const attention = actor.listeningAngle * effort
  const agree =
    listen >= 0 && (listen + actor.index + actor.gesture) % 4 === 0
      ? effort * ease(0.13, 0.33, 0.41, 0.74, elapsed - lag - 0.16 * actor.gesture)
      : 0
  // Return the burger to the tray before reaching for a work tablet.
  const handling = meal ? T.MathUtils.damp(actor.tabletBlend, actor.busy ? 1 : 0, 4.3, dt) : 0
  actor.tabletBlend = handling
  const coffee = kind === 'coffee' ? effort : 0,
    book = kind === 'read' || studying ? effort : meal * ramp(0.47, 0.98, handling)
  const checkOrder = counter && kind !== 'coffee' ? effort * (1 - speech) : 0
  const glanceDown = checkOrder * ease(0.6, 1.55, 5.68, 6.49, t % (12 + actor.energy * 6))
  const printing = kind === 'printer' && !kiosk ? effort : 0,
    reception = !counter && kind === 'welcome' ? effort : 0
  const call = kind === 'call' ? effort : 0,
    chat = kind === 'meeting' ? effort : 0
  const present = kind === 'present' ? effort : 0
  const walk = p.walk,
    lead = p.stride?.lead ?? 1
  const march = -lead * sin(gait * PI)
  const armStep = -lead * (sin(gait * PI - 0.19) * 0.93 + sin(3 * gait * PI - 0.25) * 0.07)
  const pivot = p.pivot
  const directionSign = actor.journey?.from === p.place ? -1 : 1
  const turning =
    pivot && pivot.t < 1 ? directionSign * sin(pivot.t * PI) * T.MathUtils.clamp(pivot.angle, -1.3, 1.3) : 0
  const weight = seated ? seated * (0.55 * sin(0.47 * t) + 0.45 * sin(0.23 * t + phase)) : effort * sin(t * 0.585)
  const walkingTurn = walk * (p.stride?.anticipation(p.progress, p.yaw) ?? 0)
  const thinking = (t + actor.phase * 1.64) % (23.81 + 7 * actor.energy)
  // The studio visitor approaches from behind the chair. Lower the hand
  // from the chin before the shoulders follow the turn toward them.
  const greeting = (time - actor.greetAt) * (actor.greetYaw === undefined ? 1 : 1.18)
  const turnToVisitor = actor.greetYaw === undefined ? 0 : work * ease(0, 0.32, 1.42, 1.94, greeting)
  const check = work * ease(1.25, 2.19, 4.47, 5.51, thinking) * (1 - turnToVisitor)
  const mouse = work * ease(4.12, 4.74, 8.88, 9.64, t % (13.82 + actor.energy * 3.9))
  const type = work - check
  const cycle = t % (14.7 + actor.energy * 6.32)
  const diningCycle = (time + phase * 1.8) % (17 + actor.energy * 14)
  const reach = meal * (1 - speech) * (1 - ramp(0.03, 0.46, handling)) * ease(0.05, 0.68, 4.54, 5.26, diningCycle)
  const bite = reach * ease(0.87, 2.03, 2.99, 4.42, diningCycle)
  const tap = kiosk * ease(0.54, 1.23, 1.61, 2.31, t % 4.87)
  const cupLift = ease(0.22, 0.87, 5.71, 6.45, cycle) * coffee
  const sip = ease(1.44, 2.25, 3.33, 4.17, cycle) * coffee
  // Two beats then a pause. Changing dominant hand, amplitude and
  // timing by person keeps a discussion from looking choreographed.
  const phraseTime = (phrase * (0.93 + 0.14 * actor.energy)) % 3.34
  const opening = ease(0.04, 0.45, 0.64, 1.01, phraseTime)
  const accent = ease(0.87, 1.24, 1.48, 2.09, phraseTime)
  const armWave =
    speech * (0.17 + opening * (0.57 + 0.087 * actor.gesture) + accent * (0.78 - 0.097 * actor.gesture))
  const rest = kind === 'read' ? 0.038 : 0
  const h = style.height
  const shift = p.step
  const sway = -lead * walk * cos(PI * gait - 0.14)
  let y =
    mix(0.773 * h + (0.019 * cos(2 * PI * gait - 0.27) - 0.022) * walk, p.place.seat + 0.093, seated) +
    rest * effort * (1 - seated)
  const lateral = 0.039 * sway + 0.033 * walkingTurn + 0.017 * weight + 0.018 * turning
  const pelvisYaw = 0.104 * march * walk - 0.074 * turning + 0.037 * weight
  const leg = 0.352 * h + seated * 0.04
  const feet = p.stride ? [p.stride.foot(-1, p), p.stride.foot(1, p)] : undefined
  // Let the pelvis settle over the weight-bearing leg on long outside
  // steps. A soft limit prevents the knee snapping into full extension.
  if (feet)
    for (const [j, f] of feet.entries()) {
      const hipX = 0.103 * (2 * j - 1)
      const reach = Math.hypot(
        f.x - lateral - hipX * cos(pelvisYaw),
        f.z + hipX * sin(pelvisYaw),
        y - 0.085 - f.lift,
      )
      const over = reach - 2 * leg + 0.007
      y -= Math.min(0.032, 0.48 * (over + Math.sqrt(over * over + 0.00012)))
    }
  const root = v(lateral, y, 0.046 * seated - 0.033 * shift + 0.009 * walk * sin(2 * PI * gait))
  const lean =
    0.023 +
    0.012 * breathe +
    (0.042 + 0.021 * actor.energy + 0.016 * sin(2 * PI * gait - 1.24)) * walk +
    0.325 * shift +
    -0.082 * watching * seated +
    work * (0.127 + 0.044 * sin(0.68 * t) + 0.016 * sin(0.93 * t)) -
    check * 0.192 +
    chat * (0.047 + 0.034 * weight + 0.067 * speech + 0.045 * agree) +
    book * 0.022 +
    printing * 0.16 +
    0.06 * reception +
    0.103 * meal +
    0.073 * tap +
    0.041 * bite
  const twist =
    -0.135 * armStep * walk +
    0.265 * walkingTurn +
    0.056 * weight +
    0.162 * turning +
    0.2 * attention +
    0.083 * mouse -
    0.102 * check +
    (actor.greetYaw ?? 0) * 0.22 * turnToVisitor +
    actor.handedness * (accent - opening) * speech * 0.098
  rig.mesh.position.set(p.x, 0, p.z)
  rig.mesh.rotation.y = p.yaw
  rig.pelvis.position.copy(root)
  rig.pelvis.rotation.set(0.08 * seated + 0.038 * shift, pelvisYaw, 0.052 * sway - 0.026 * weight)
  rig.body.position.copy(root)
  rig.body.rotation.set(
    lean,
    twist,
    -0.029 * sway - 0.089 * walkingTurn + 0.031 * weight + 0.039 * check - 0.033 * turning,
    'YXZ',
  )
  rig.body.scale.set(style.build, h + 0.009 * breathe, 1 + 0.01 * breathe)
  function torso(x: number, y: number, z: number) {
    return v(x * style.build, y * rig.body.scale.y, z * rig.body.scale.z)
      .applyQuaternion(rig.body.quaternion)
      .add(root)
  }
  const head = rig.face
  head.position.copy(torso(0, 0.766, 0.018 - 0.009 * walk))
  head.position.y -= 0.009 * walk * cos(2 * PI * gait - 0.31)
  let look = 0.045 * sin(0.916 * t) + 0.04 * sin(0.45 * t) + twist * (1 - 0.78 * walk) + 0.56 * walkingTurn
  if (work) look += check * 0.242 * sin(1.55 * t) + 0.069 * sin(1.34 * t) * work
  look += 0.73 * attention + 0.28 * turning + speech * actor.handedness * (0.19 * opening - 0.163 * accent)
  const glance = (t * 1.19) % (6.91 + actor.energy * 2.55)
  look += effort * (1 - speech) * ease(0.35, 0.69, 1.52, 2.25, glance) * (actor.index % 2 ? 1 : -1) * 0.131
  look += (kind === 'coffee' ? (p.place.x < 7 ? 1 : -1) * 0.36 : 0) * (1 - sip) * effort
  // Look up from the desk, acknowledge the visitor and settle back into
  // the current pose, without interrupting a stride or a meeting gesture.
  const hello = ease(0, 0.37, 1.21, 1.86, greeting) * (work + meal * (1 - bite)) * (1 - speech)
  if (actor.focus) look *= 0.5
  if (actor.greetYaw === undefined) look += hello * actor.handedness * 0.34
  else look = mix(look, actor.greetYaw, hello)
  look += checkOrder * (1 - glanceDown) * (0.35 + 0.06 * sin(t))
  const nod =
    hello * (-0.29 + 0.16 * ease(0.46, 0.68, 0.73, 1.05, greeting)) +
    0.019 * sin(t * 1.41) +
    0.092 * agree +
    speech * (0.059 * accent - 0.046 * opening + 0.019 * sin(5 * phrase)) +
    0.016 * sin(gait * 2 * PI - 0.22) * walk
  const pitch =
    -0.066 +
    nod +
    -0.127 * watching * seated +
    0.114 * work -
    0.14 * check +
    0.263 * book -
    0.207 * sip +
    0.14 * shift +
    0.11 * printing +
    0.12 * meal * (1 - book) +
    0.347 * glanceDown -
    0.125 * (checkOrder - glanceDown) +
    0.079 * bite +
    0.065 * kiosk
  const gaze = T.MathUtils.damp(head.rotation.y, look, 6.8, dt)
  actor.lastFrame = time
  head.rotation.set(
    pitch,
    gaze,
    0.021 * sin(0.77 * t) +
      0.097 * call -
      0.018 * sway -
      0.051 * attention +
      0.048 * speech * actor.handedness * accent +
      0.08 * check,
    'YXZ',
  )
  const local = (x: number, y: number, z: number) =>
    v(x, y, z).applyQuaternion(head.quaternion).add(head.position)
  if (rig.tail) {
    rig.tail.position.copy(local(0.012, 0.086, -0.279))
    rig.tail.rotation.set(
      0.088 + 0.13 * walk * sin(PI * 2 * gait - 0.15) + 0.15 * shift,
      0.06 * sin(0.87 * t),
      0.14 * walk * march + 0.036 * sin(0.74 * t),
    )
    rig.tail.quaternion.premultiply(head.quaternion)
  }
  rig.brows.position.copy(local(0, 0.101 + speech * 0.015 + 0.002 * breathe, 0.232))
  rig.brows.quaternion.copy(head.quaternion)
  actor.gazeOffset = T.MathUtils.damp(
    actor.gazeOffset,
    T.MathUtils.clamp((target - gaze) * 0.014 + 0.006 * sin(0.791 * t), -0.01, 0.01),
    19,
    dt,
  )
  rig.eyes.position.copy(local(actor.gazeOffset, 0.016 + 0.002 * breathe - 0.005 * agree, 0.232))
  rig.eyes.quaternion.copy(head.quaternion)
  const blink = (t + 0.23 * actor.index) % (3.13 + actor.energy * 2.5)
  rig.eyes.scale.y = 1 - 0.94 * ease(0.0, 0.068, 0.117, 0.192, blink)
  rig.lips.position.copy(local(0, -0.111, 0.229))
  rig.lips.quaternion.copy(head.quaternion)
  const syllable = (0.5 + 0.5 * sin(t * 19.8 + sin(11 * t))) * (0.58 + 0.42 * sin(t * 6.73))
  rig.lips.scale.y = 1 + syllable * (speech + call * 0.78) * 2.3
  rig.lips.scale.x = 1 + 0.17 * sin(t * 9) * speech

  const cup = rig.mug
  cup.position.set(0.142, 1.217, 0.592)
  if (counter) cup.position.set(0.148, 1.14 + 0.014 * breathe, 0.393)
  cup.position.lerp(v(0.176, 1.258, 0.424), cupLift)
  const lip = local(0, -0.116, 0.229)
  cup.position.lerp(lip.add(v(0.014, -0.034, 0.118)), sip)
  cup.rotation.set(-sip * 0.7, look * sip, 0)
  const foodCentre = v(0, 0.937, 0.655)
  if (meal && food && bite > 0) {
    const start = foodCentre.clone()
    foodCentre.lerp(local(0, -0.158, 0.351), bite)
    foodCentre.y += 0.057 * sin(PI * bite)
    food.matrix.makeTranslation(foodCentre.x - start.x, foodCentre.y - start.y, foodCentre.z - start.z)
  }
  const tablet = rig.tablet
  tablet.position.set(0, 1.035 + 0.019 * sin(2 * t), 0.474)
  if (studying) tablet.position.set(0, 1.1 + 0.014 * sin(1.48 * t), 0.399)
  if (meal) tablet.position.set(0, 1.098 + 0.012 * sin(1.33 * t), 0.372)
  tablet.rotation.set(-0.48 + 0.022 * breathe, PI, 0, 'YXZ')
  rig.phone.position.copy(local(0.288, -0.065, 0.027))
  rig.phone.quaternion.copy(head.quaternion)
  if (checkOrder) {
    rig.phone.position.set(0.171, 0.973 + glanceDown * 0.282 + 0.011 * breathe, 0.255 + glanceDown * 0.164)
    rig.phone.rotation.set(-0.67 + glanceDown * 0.289, PI / 2, 0, 'YXZ')
  }
  for (const limb of rig.limbs) {
    const i = limb.side
    const foot = feet?.[i > 0 ? 1 : 0]
    const onSofa = p.place.kind === 'read'
    const tSeat = p.approach ?? 1
    const early = p.place.turn >= 0 === i > 0
    const placeFoot = early ? ramp(0.245, 0.524, tSeat) : ramp(0.435, 0.715, tSeat)
    const lower = p.place.seat > 0
    const offset = lower ? (ramp(0.236, 0.734, tSeat) - placeFoot) * 0.58 : 0
    // Transfer weight between the feet to turn in place at a chair.
    let stepUp = lower ? 0.069 * sin(PI * placeFoot) : 0,
      pivot = 0
    if (p.pivot && p.pivot.t < 1) {
      const { t: spin, angle } = p.pivot
      const pairs = Math.abs(angle) > 1.7 ? 2 : 1
      const seq = spin * pairs,
        base = Math.floor(seq),
        first = i * angle > 0
      const f = ramp(first ? 0 : 0.43, first ? 0.57 : 1, seq - base)
      pivot = angle * (ramp(0, 1, (base + f) / pairs) - ramp(0, 1, spin))
      stepUp += 0.056 * sin(PI * f) * Math.min(1, Math.abs(angle) * 2.5)
    }
    const ankle = v(
      foot?.x ?? i * (0.119 + 0.011 * seated) * cos(pivot),
      0.087 + (foot?.lift ?? stepUp) + (onSofa ? 0.04 * seated : 0),
      foot?.z ?? -i * 0.119 * sin(pivot) + offset + 0.043 * shift + seated * (onSofa ? 0.461 : 0.37),
    )
    const hip = root.clone().add(v(0.103 * i, 0.002, 0).applyQuaternion(rig.pelvis.quaternion))
    solve(limb.thigh, limb.shin, hip, ankle, legPole, leg)
    limb.shoe.position.copy(ankle)
    limb.shoe.rotation.set(foot?.pitch ?? 0, foot?.yaw ?? i * 0.069 + pivot, 0, 'YXZ')
    const leading = i === actor.handedness
    const beat = leading ? armWave : armWave * (actor.gesture === 2 ? 0.72 : 0.16) + speech * 0.15 * accent
    const swing = i * armStep
    const shoulder = torso(0.233 * i, 0.427 + beat * 0.039 + walk * 0.012 * swing, 0.018 * beat)
    let flex = 1.398 - 0.321 * swing * walk - 0.73 * shift
    let wrist = -i * (1.32 + 0.072 * breathe - 0.27 * swing * walk)
    let yaw = -i * (0.077 + 0.119 * walk)
    const palm = v(
      shoulder.x + i * (0.059 + 0.052 * shift + (0.016 + 0.03 * swing) * walk) + 0.026 * walkingTurn,
      shoulder.y - 0.585 * h + (0.018 + 0.039 * swing * swing + 0.019 * swing) * walk + 0.308 * shift,
      shoulder.z + 0.058 + (swing * 0.201 + 0.02) * walk + 0.192 * shift + 0.017 * sin(0.917 * t + i) * effort,
    )
    if (watching && seated) {
      // Hands rest on the legs, clear of both cup holders.
      const rest = v(i * (0.114 + 0.029 * actor.energy), 0.748 + 0.014 * breathe, 0.328 + 0.017 * weight)
      palm.lerp(rest, watching * (1 - 0.86 * speech))
      flex = mix(flex, 0.18, watching)
      wrist = mix(wrist, -i * 0.28, watching)
      yaw = mix(yaw, -i * 0.42, watching)
    } else if (meal) {
      const rest = v(i * 0.239, 0.858 + 0.013 * breathe, 0.439 + 0.017 * sin(t * 1.29 + i))
      rest.lerp(foodCentre.clone().add(v(i * 0.122, 0, -0.016)), reach)
      palm.lerp(rest, meal * (1 - speech))
      flex = mix(flex, 0.17 - 0.399 * bite, meal)
      wrist = mix(wrist, -i * (0.26 + 1.12 * reach), meal)
      yaw = mix(yaw, -i * (0.08 + 0.54 * reach), meal)
    } else if (kiosk && i === 1) {
      palm.lerp(
        v(0.187 + 0.105 * sin(0.81 * t), 1.039 + tap * (0.359 + 0.106 * cos(t)), 0.301 + tap * 0.257),
        kiosk,
      )
      flex = mix(flex, -0.72 * tap, kiosk)
    } else if (work) {
      const typing = ease(0.28, 1, 5.38, 5.95, t % (8.16 + actor.energy * 2.22))
      const key = sin(t * (i === 1 ? 20 : 18) + i * 2.1 + sin(t * 5.13)) * typing * (i < 0 ? 1 - mouse : 1)
      flex = mix(flex, 0.148 + key * 0.092, work)
      wrist = mix(wrist, -i * 0.108 - 0.06 * key, work)
      yaw = mix(yaw, -i * 0.12, work)
      if (i > 0) {
        flex = mix(flex, -1.12, check)
        wrist = mix(wrist, -0.94, check)
      }
      const keyboard = v(
        0.046 + i * 0.108 + 0.023 * typing * sin(t * 4.6 + i),
        0.911 + 0.011 * key,
        0.541 + 0.018 * typing * cos(t * 7.3 + i),
      )
      if (i < 0) keyboard.lerp(v(-0.272 + 0.032 * sin(3.02 * t), 0.937, 0.578 + 0.046 * sin(2.47 * t)), mouse)
      palm.lerp(keyboard, type)
      palm.lerp(i > 0 ? local(0.149, -0.163, 0.207) : v(-0.26, 0.809, 0.177), check)
    }
    if (chat) {
      const poised = actor.gesture === 1 && leading ? 0.046 : 0.0
      const restX = 0.146 + 0.044 * sin(phase + i) + 0.026 * weight
      palm.lerp(
        v(
          i * (restX + beat * (0.101 + 0.068 * sin(phrase * 3.4))),
          (bench ? 0.71 : 0.892) + poised + beat * (bench ? 0.429 : 0.298),
          (bench ? 0.295 : 0.443) + beat * (0.064 + 0.051 * sin(phrase * 4.12 + i)) + 0.024 * i,
        ),
        chat,
      )
      flex = mix(flex, 0.111 - beat * 0.79, chat)
      wrist = mix(wrist, -i * (0.202 + beat * 2.22), chat)
      yaw = mix(yaw, -i * (0.28 + 0.071 * weight + 0.37 * beat), chat)
    } else if (speech > 0.001 || present) {
      const k = Math.min(1, present * (0.19 + 0.13 * actor.energy) + speech)
      palm.lerp(v(i * (0.225 + 0.164 * beat), 0.929 + 0.376 * beat, 0.268 + 0.145 * beat), k)
      flex = mix(flex, 0.54 - 0.999 * beat, k)
      wrist = mix(wrist, -i * (0.611 + beat * 1.61), k)
    }
    if (i === 1) {
      if (coffee) palm.lerp(cup.position.clone().add(v(0.111, 0, 0)), coffee)
      if (checkOrder) palm.lerp(rig.phone.position.clone().add(v(0.042, -0.052, 0)), checkOrder)
      if (call) palm.lerp(rig.phone.position.clone().add(v(0.042, -0.058, 0)), call)
    } else if (coffee && !counter) palm.lerp(v(-0.24, 1.222, 0.494), coffee)
    if (book) {
      const touch = i === 1 && meal ? ease(1.1, 1.85, 2.59, 3.24, t % 5.92) : 0
      const hand = v(i * 0.184 - touch * 0.114, -0.053 + touch * (0.074 + 0.024 * sin(6 * t)), -0.041 * touch)
      palm.lerp(tablet.position.clone().add(hand), book)
    }
    if (printing)
      palm.lerp(v(i * 0.131, 1.14 + 0.18 * sin(t * 3.264 + i), 0.449 + 0.059 * cos(t * 3.264)), printing)
    if (reception && !actor.conversing)
      palm.lerp(v(i * 0.116, 0.893 + 0.012 * breathe, 0.231 + i * 0.036), reception)
    const hold =
      (i === 1 || !counter ? coffee : 0) + book + printing + reception + (i === 1 ? call + checkOrder : 0)
    if (hold) {
      flex = mix(flex, book ? -0.24 : checkOrder ? -0.67 : call ? -1.17 : coffee && i === 1 ? -0.33 : 0.14, hold)
      wrist = mix(wrist, -i * (printing || reception || (coffee && i < 0) ? 0.18 : 1.17), hold)
    }
    // Pull hands up before reaching past a desk edge when sitting down,
    // and follow the reverse path while getting up.
    if (seated && p.approach !== undefined) {
      const transition = sin(PI * effort) * seated
      palm.y += transition * 0.223
      palm.z -= transition * 0.053
    }
    limb.palm.rotation.set(flex, yaw, wrist, 'YXZ')
    const joint = palm.clone().add(v(0, 0, -0.055).applyQuaternion(limb.palm.quaternion))
    const pole = v(i * (0.65 + 0.29 * beat), -0.98, -1.31)
    solve(limb.arm, limb.forearm, shoulder, joint, pole, 0.291 * h)
    limb.palm.position.copy(palm)
  }
  small(cup, coffee)
  small(tablet, book)
  small(rig.phone, call + checkOrder)
}
