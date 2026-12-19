// Homecoming. Original theme in D minor. The six pulses of the harbour
// melody reappear in the horns across the bar lines of the march.
// Each phrase is [eighth note offset, MIDI pitch, duration in eighths].
// prettier-ignore
const harbour = [
  [[0,69,2],[2,72,1],[3,74,2.8]], [[0,76,1],[1,74,1],[2,72,1],[3,69,2.7]],
  [[0,67,2],[2,69,1],[3,65,1.9],[5,64,1]], [[0,62,4.7],[5,64,.77]],
  [[0,65,1],[1,67,1],[2,69,1],[3,72,2.9]], [[0,70,2],[2,69,1],[3,67,2.8]],
  [[0,65,1.85],[2,64,.9],[3,62,1.9],[5,61,.95]], [[0,62,4.6]],
  [[0,74,2.6],[3,77,1.9],[5,76,.93]], [[0,74,1.9],[2,72,.9],[3,69,2.95]],
  [[0,70,1.98],[2,69,.91],[3,67,2],[5,65,.9]], [[0,64,3.8],[4,67,1.9]],
  [[0,69,1],[1,72,1],[2,74,1],[3,76,1.9],[5,77,.94]], [[0,76,1.9],[2,74,1],[3,72,1],[4,69,1],[5,67,.91]],
  [[0,65,2.95],[3,64,1.9],[5,61,.93]], [[0,62,5]]
]
// prettier-ignore
const seaChords = [
  [38,45,50,53,57,62], [36,43,48,52,55,60],
  [34,41,46,50,53,57], [38,45,50,53,57,62],
  [41,48,53,57,60,65], [36,43,48,52,55,60],
  [33,40,45,49,52,57], [38,45,50,53,57,62],
  [34,41,46,50,53,58], [41,48,53,57,60,65],
  [43,50,55,58,62,67], [36,43,48,52,55,60],
  [38,45,50,53,57,62], [36,43,48,52,55,60],
  [33,40,45,49,52,57], [38,45,50,53,57,62],
]
// prettier-ignore
const call = [
  [[0,57,2.5],[3,60,.9],[4,62,3.75]], [[0,64,1.7],[2,62,.9],[3,60,.83],[4,57,3.25]],
  [[0,55,2.8],[3,57,.91],[4,53,2.8],[7,52,.84]], [[0,50,4.6],[6,52,1.7]],
  [[0,53,.86],[1,55,.9],[2,57,1.6],[4,60,3.76]], [[0,58,2.8],[3,57,.91],[4,55,2.8],[7,53,.93]],
  [[0,52,2.3],[3,49,.88],[4,52,1.9],[6,57,1.87]], [[0,50,4.68],[6,57,.87],[7,60,.83]],
  [[0,62,3.7],[4,65,2.9],[7,64,.91]], [[0,65,1.7],[2,64,1.66],[4,60,2.7],[7,57,.94]],
  [[0,58,2.88],[3,57,.85],[4,55,1.75],[6,62,1.82]], [[0,64,3.76],[4,60,1.79],[6,55,1.65]],
  [[0,57,.85],[1,60,.85],[2,62,1.84],[4,65,2.87],[7,64,.9]], [[0,64,1.79],[2,62,1.82],[4,60,1.76],[6,55,1.76]],
  [[0,57,1.88],[2,52,1.93],[4,49,2.8],[7,52,.72]], [[0,50,4.9]],
]
// prettier-ignore
const rally = [
  [[0,62,1.65],[2,62,.8],[3,62,.85],[4,65,1.8],[6,64,1.85]],
  [[0,60,2.9],[3,55,.8],[4,60,1.5],[6,64,1.92]],
  [[0,65,3.8],[4,62,1.78],[6,58,1.84]],
  [[0,57,1.36],[1.5,53,1.32],[3,50,1.9],[6,57,1.8]],
  [[0,65,2.6],[3,64,.87],[4,65,.86],[5,67,.87],[6,69,1.85]],
  [[0,67,1.9],[2,64,1.82],[4,60,3.7]],
  [[0,61,2.7],[3,64,.89],[4,69,2.65],[7,67,.81]],
  [[0,65,1.82],[2,64,1.7],[4,62,3.33]],
]
const rhythm = {
  home: 60 / (80 * 3),
  march: 60 / (128 * 2),
  rush: 60 / (144 * 2),
}
// The scheduler requests just the next bar, so pausing and focus changes
// don't advance the music independently of gameplay.
export function scoreBar(scene, bar, level, play) {
  const tick = rhythm[scene]
  const k = bar % 16
  const [root, fifth, base, third, top, high] = seaChords[k]
  const note = (voice, at, pitch, duration, gain, pan = 0) => play(voice, pitch, at * tick, duration * tick, gain, pan)
  const kit = (voice, at, gain, pan = 0, detune = 0) => note(voice, at, detune, 9, gain, pan)
  if (scene === 'home') {
    const answer = bar % 32 >= 16
    const turn = k >= 8
    const ripples = bar % 2 ? [root, base, top, fifth, third, high] : [root, fifth, third, base, top, third]
    for (const [i, n] of ripples.entries()) {
      if (k % 8 === 7 && i >= 3) break
      note('lyre', i + (i % 3 === 1 ? 0.027 : 0), n, 5.5, [0.73, 0.38, 0.39, 0.53, 0.39, 0.28][i], -0.29 + i * 0.079)
    }
    if (k % 4 === 0) kit('cym', 0, 0.115, -0.32, -3)
    note('cello', 0, base, 5.99, answer ? 0.27 : 0.21, -0.26)
    if (turn || answer) note('violin', 0.09, top + 12, 5.72, 0.16, 0.41)
    if (answer) {
      kit('skin', 0, 0.47, -0.14)
      kit('rim', 3, 0.29, 0.24, 6)
      if (k % 2 === 0) kit('stick', 4.5, 0.145, 0.38, 2)
    }
    const voice = answer ? (turn ? 'violin' : 'horn') : turn ? 'flute' : 'lyre'
    for (const [i, n, d] of harbour[k]) {
      note(
        voice,
        i,
        n - (voice === 'horn' ? 12 : 0),
        voice === 'lyre' ? d + 3 : d,
        voice === 'lyre' ? 0.75 : voice === 'flute' ? 0.354 : 0.42,
        0.09,
      )
      if (answer && i === 0) note('lyre', i + 0.062, n, 5, 0.48, -0.17)
    }
    return 6 * tick
  }
  const fast = scene === 'rush',
    cycle = Math.floor(bar / 16) % 3
  const driving = fast || cycle === 2
  const quiet = !fast && (cycle === 1 ? k < 4 : cycle === 0 && k >= 8 && k < 12)
  const percussion = quiet ? 0.64 : 1
  // Bowed ostinato, changing the bow direction every other bar.
  const pattern =
    bar % 2 ? [base, fifth, third, base, top, third, base, fifth] : [base, third, fifth, base, top, third, fifth, third]
  for (const [i, n] of pattern.entries()) {
    const accent = i === 0 || i === 3 || i === 6
    if (quiet && !accent) continue
    note('pizz', i, n, 0.89, accent ? 0.42 : 0.245, -0.27)
    if (driving || (k >= 4 && k <= 11)) note('spicc', i + 0.036, n + 12, 0.83, accent ? 0.31 : 0.195, 0.3)
    if (fast && (i === 1 || i === 5)) note('spicc', i + 0.5, n + 12, 0.46, 0.225, 0.42)
    if (driving && accent) note('brass', i + 0.04, base, 1.27, 0.265, -0.19)
  }
  for (const i of [0, 4]) {
    note('bass', i, root, 3.82, 0.46, -0.07)
    if (!quiet) note('cello', i + 0.03, i === 0 ? base : fifth, 3.76, 0.265, -0.32)
  }
  const part = fast ? rally[k % 8] : call[k]
  const lead = fast ? 'trumpet' : quiet ? 'flute' : cycle === 1 ? 'violin' : 'horn'
  for (const [at, p, d] of part) {
    note(
      lead,
      at,
      p + (['violin', 'flute'].includes(lead) ? 12 : 0),
      d,
      lead === 'trumpet' ? 0.34 : lead === 'flute' ? 0.34 : lead === 'violin' ? 0.47 : 0.59,
      0.08,
    )
    if (driving || lead === 'horn') note('violin', at + 0.025, p + 12, d, driving ? 0.284 : 0.253, -0.21)
    if (fast && d > 1) note('horn', at, p - 12, d, 0.46, 0.13)
  }
  // Secondary motifs evoke the boulder, Circe's lyre and Poseidon's surf.
  if (!quiet && k % 2 === 1) {
    if (level === 0) kit('timp2', 5, 0.27, -0.31, root - 37)
    if (level === 1) [top, third, base, third].forEach((n, i) => note('lyre', 4 + i, n + 12, 3, 0.34, -0.47))
    if (level === 2) kit('crash', 4, 0.15, 0.48, -7)
  }
  if (k % 4 === 0) {
    kit('crash', 0, bar === 0 ? 0.49 : 0.33, 0.29)
    kit('timp2', 0, 0.43, -0.08, root - 37)
  }
  if (k % 4 === 3) {
    const run = k === 15 ? [45, 49, 52, 57, 61, 64, 69, 73] : [root, fifth, base, third, top, high, top + 12, high + 12]
    run.forEach((pitch, i) => note('lyre', 4 + i * 0.49, pitch, 3, 0.248 + i * 0.034, -0.31 + i * 0.094))
  }
  const accents = driving ? [0, 1.5, 3, 4, 6, 7] : k % 2 ? [0, 3, 4, 6.5] : [0, 3, 6]
  for (const i of accents) {
    const heavy = i === 0 || i === 4
    kit(heavy ? 'drum' : 'war', i, (heavy ? 0.72 : 0.42) * percussion, heavy ? -0.09 : 0.16, i === 0 ? 0 : (i % 4) - 1)
  }
  for (const i of [2, 6]) {
    kit('tenor', i, 0.34 * percussion, 0.19)
    kit('snare', i, (driving ? 0.238 : 0.168) * percussion, -0.23, 1)
  }
  if (!quiet) for (const i of [1, 3, 5, 7]) kit('stick', i, 0.111 + (i % 4 === 1 ? 0.04 : 0), 0.37, 5)
  if (k % 4 === 3)
    for (const [j, i] of [5, 5.5, 6, 6.5, 7, 7.5].entries())
      kit('snare', i, 0.085 + 0.043 * j, -0.32 + j * 0.113, j % 2)
  return 8 * tick
}
