// Local paths, furniture and planting share each future building's survey.
// Clearing a site's garden key removes the path as well as the whole grove.
const spines = {
  orchard: [
    [-3.95, -5.18],
    [-3.23, -2.2],
    [-0.6, -0.65],
    [3.3, 1.11],
    [6.33, 1.6],
    [9.93, 1.83],
  ],
  reading: [
    [-5.76, 0.95],
    [-2.54, 0.88],
    [0.25, -0.1],
    [1.4, -3.33],
    [1.25, -7.16],
  ],
  pergola: [
    [9.65, -4.55],
    [5.41, -3.24],
    [1.18, -3.46],
    [-2.23, -1.69],
    [-3.15, 0.97],
    [-1.55, 3.68],
    [2.34, 4.64],
    [6.8, 6.1],
  ],
  meadow: [
    [-9.68, 1.56],
    [-7.2, 0.82],
    [-3, 0.18],
    [0.7, -1.05],
    [2.4, -2],
    [7.8, -3.8],
  ],
}

export function gardenTrails(sites, curve) {
  return sites
    .filter((site) => site.garden)
    .map(({ x, z, turn, garden }) => {
      const c = Math.cos(turn),
        s = Math.sin(turn)
      const path = curve(spines[garden].map(([u, v]) => [x + u * c + v * s, z - u * s + v * c]))
      return [path.getSpacedPoints(Math.ceil(path.getLength() * 4)), garden === 'meadow' ? 1.83 : 1.49]
    })
}

export function furnishGarden(name, { at, tree, bench, box, ball, rounded, lilacs, lampPost, night }) {
  const half = Math.PI / 2
  // Clusters vary in height and colour but leave the edge of the lawn open.
  function border(points) {
    for (const [i, [x, z, r]] of points.entries()) {
      if (i % 3) lilacs(x, z, r)
      else ball(x, 0.22 + r * 0.42, z, r, 0x548353, 0.79)
    }
  }
  if (name === 'orchard') {
    tree(-0.52, -2.12, 3.13, 'leaf', 0x98ae55)
    tree(2.97, -1.57, 3.96, 'leaf', 0xe49c82)
    bench(-2.16, 0.11, -2.14)
    border([
      [1.86, -1.53, 0.52],
      [2.56, -0.86, 0.44],
      [3.27, -0.7, 0.41],
      [4.08, -0.92, 0.65],
    ])
    lampPost(4.91, 0.04, 2.35)
  } else if (name === 'reading') {
    tree(-1.76, -2.46, 4.34, 'leaf', 0x54865a)
    tree(2.49, 3.03, 2.99, 'poplar')
    bench(-0.26, -2.59, 0.32)
    lampPost(0.35, -4.1, 2.15)
    border([
      [-2.64, 2.79, 0.61],
      [-1.8, 2.62, 0.61],
      [-0.97, 2.29, 0.47],
      [-0.41, 1.98, 0.41],
    ])
  } else if (name === 'pergola') {
    tree(-2.91, -4.02, 4.39, 'leaf', 0x648f55)
    tree(3.62, 1.83, 3.47, 'leaf', 0x9bb559)
    lampPost(-4.29, -0.65, 2.48)
    lampPost(4.69, -1.91, 1.27)
    border([
      [-1.94, -4.43, 0.67],
      [-1.49, -3.76, 0.44],
      [-1.02, -3.95, 0.35],
    ])
    // An open timber arbour, with daylight between the slats.
    at(0.68, -0.34, 0.13, () => {
      rounded(0, 0.176, 0, 4.42, 0.117, 3.12, 0.31, 0xcda776)
      for (const side of [-1, 1]) {
        for (const end of [-1, 1]) {
          box(end * 1.72, 1.6, side * 1.09, 0.164, 2.83, 0.164, 0x905031)
          box(end * 1.72, 0.37, side * 1.09, 0.27, 0.41, 0.27, 0x827463)
        }
        box(0, 2.89, side * 1.09, 4.48, 0.235, 0.16, 0xad6935)
        box(0, 2.75, side * 1.09, 3.17, 0.051, 0.12, 0xffcf81, night)
      }
      for (let n = -5; n <= 5; n++) box(n * 0.402, 3.084, 0, 0.157, 0.193, 3.21, 0xd49c5d)
      bench(0, -0.56, -half)
      for (let i = 0; i < 6; i++)
        ball(-1.85 + i * 0.089, 3.19, -1.1 + i * 0.44, 0.48, i % 2 ? 0x63954d : 0x8aa553, 0.61)
      border([
        [2.07, -1.18, 0.4],
        [2.26, -0.54, 0.46],
        [2.21, 0.29, 0.5],
        [1.98, 1.06, 0.63],
      ])
    })
    border([
      [0.38, 2.98, 0.61],
      [1.29, 3.14, 0.53],
      [2.12, 3.12, 0.48],
      [2.86, 2.96, 0.53],
      [3.61, 2.68, 0.44],
    ])
  } else if (name === 'meadow') {
    // The former restaurant site stays mostly grass, framed by flowering trees.
    tree(-2.67, -3.03, 4.75, 'leaf', 0xe99792)
    tree(0.12, -3.68, 3.48, 'leaf', 0xf1b6a0)
    tree(3.41, 2.59, 3.67, 'leaf', 0x5c8d61)
    bench(-3.03, -1.41, -1.39)
    bench(3.3, 0.8, 1.19)
    border([
      [-4.63, -2.14, 0.61],
      [-4.08, -2.86, 0.54],
      [-3.51, -3.55, 0.6],
      [-2.67, -3.91, 0.72],
      [-1.78, -4.1, 0.62],
    ])
    border([
      [1.63, 2.52, 0.54],
      [2.31, 3.12, 0.54],
      [2.89, 3.64, 0.49],
      [3.71, 3.52, 0.55],
      [4.25, 2.91, 0.47],
    ])
    lampPost(-1.31, -1.96, 2.49)
    lampPost(1.78, 0.33, 1.39)
  }
}
