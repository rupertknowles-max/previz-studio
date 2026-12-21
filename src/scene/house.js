import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { poolShader } from './sky.js'

export function buildSet() {
  const group = new T.Group(),
    batches = new Map()
  let seed = 717
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  function material(color, grain = 0, wood = false) {
    const m = new T.MeshStandardMaterial({ color, side: T.DoubleSide })
    if (grain) {
      const data = new Uint8Array(512 * 512 * 4)
      for (let y = 0; y < 512; y++) {
        let shift = random() * 0.5
        for (let x = 0; x < 512; x++) {
          const i = 4 * (512 * y + x)
          const t =
            255 -
            grain *
              (random() * 0.52 +
                (wood ? shift : 0.18 + 0.13 * Math.sin((x + y) / 43)))
          data[i] = data[i + 1] = data[i + 2] = t
          data[i + 3] = 255
        }
      }
      const map = new T.DataTexture(data, 512, 512)
      map.wrapS = map.wrapT = T.RepeatWrapping
      map.generateMipmaps = true
      map.minFilter = T.LinearMipmapLinearFilter
      map.magFilter = T.LinearFilter
      map.needsUpdate = true
      m.map = map
      m.bumpMap = map
      m.bumpScale = 0.014
    }
    return m
  }
  const white = material(0xfff4dc, 56),
    wood = material(0x945130, 120, true),
    dark = material(0x241d19),
    sand = material(0xc8986a, 136),
    tile = material(0xe6c7a4, 70),
    green = material(0x34391f),
    leaf = material(0x656538),
    fabric = material(0xf5e1bb, 88),
    rock = material(0x715443, 130)
  const glow = new T.MeshBasicMaterial({ color: 0xffda94 })
  const glass = material(0x8aa0ad)
  Object.assign(glass, { transparent: true, opacity: 0.17, depthWrite: false })
  function add(g, m, x, y, z, ry = 0, rz = 0) {
    g.rotateZ(rz)
    g.rotateY(ry)
    g.translate(x, y, z)
    if (!batches.has(m)) batches.set(m, [])
    batches.get(m).push(g.index ? g.toNonIndexed() : g)
  }
  function box(m, x, y, z, w, h, d, ry = 0, rz = 0) {
    add(new T.BoxGeometry(w, h, d), m, x, y, z, ry, rz)
  }
  function rod(m, a, b, r, t = r) {
    const axis = b.clone().sub(a),
      mid = b.clone().lerp(a, 0.5)
    const g = new T.CylinderGeometry(t, r, axis.length(), 7)
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        axis.normalize(),
      ),
    )
    add(g, m, mid.x, mid.y, mid.z)
  }
  const V = (...args) => new T.Vector3(...args)
  box(sand, 0, -0.65, 0, 220, 1, 220)
  box(dark, 0, -0.07, 0, 19, 0.38, 8)
  box(tile, 0, 0.22, 0, 20, 0.2, 9)
  box(wood, 0, 3.66, 0, 20, 0.2, 8.7)
  box(white, 0, 3.99, 0, 20.25, 0.51, 9)
  box(dark, 0, 4.27, 0, 20.28, 0.065, 9.03)
  box(wood, 0, 1.92, -3, 18, 3.32, 0.18)
  box(white, -8.7, 1.92, 0, 0.3, 3.32, 6)
  box(wood, 8.7, 1.92, 0, 0.22, 3.32, 6)
  box(white, 2, 1.92, -0.7, 0.18, 3.32, 4.5)
  for (let i = 0; i < 12; i++) {
    const x = -8.7 + i * 1.58
    box(dark, x, 1.93, 2.85, 0.066, 3.26, 0.13)
    if (i < 11) box(glass, x + 0.79, 1.93, 2.85, 1.52, 3.21, 0.04)
  }
  for (const y of [0.36, 3.5]) box(dark, 0, y, 2.85, 17.5, 0.09, 0.1)
  for (let i = 0; i < 31; i++)
    box(wood, 4 + i * 0.156, 1.93, 3, 0.072, 3.25, 0.16)
  for (let i = 0; i < 64; i++)
    box(wood, 9, 1.93, 3 - i * 0.096, 0.19, 3.24, 0.05)
  for (let i = 0; i < 5; i++)
    box(dark, 9.62, 1.93, 3.62 - i * 1.88, 0.12, 3.26, 0.12)
  // Travertine fireplace and chimney
  const stones = [0xc59c76, 0xe2c09a, 0xb68c66, 0xd8ae86, 0xad8568].map((c) =>
    material(c, 105),
  )
  box(rock, 3, 2.9, 2.8, 2, 5.2, 1.9)
  for (let j = 0; j < 26; j++) {
    let x = 1.97
    while (x < 4) {
      const w = Math.min(4.03 - x, 0.32 + random() * 0.82)
      box(
        stones[Math.floor(random() * 5)],
        x + w / 2,
        0.42 + j * 0.201,
        2.81,
        w - 0.008,
        0.195,
        1.93 + random() * 0.032,
      )
      x += w
    }
  }
  for (let i = 0; i < 3; i++)
    box(tile, -3, 0.22 - i * 0.13, 4.65 + i * 0.42, 10, 0.15, 0.44)
  for (let i = 0; i < 18; i++)
    box(glow, 9 - i * 1.06, 3.55, 3.65, 0.086, 0.02, 0.086)
  box(glow, 0, 3.42, -2.85, 17, 0.04, 0.05)
  box(wood, -3, 0.61, -1.7, 7, 0.58, 0.72)
  box(white, -3, 0.935, -1.7, 7.1, 0.07, 0.8)
  for (let i = 0; i < 3; i++) {
    const x = -6 + i * 0.88
    box(dark, x, 2.95, -0.9, 0.02, 1.3, 0.02)
    add(new T.SphereGeometry(0.17), glow, x, 2.3, -0.9)
  }
  for (let i = 0; i < 4; i++) {
    box(fabric, -3 + i * 0.92, 0.64, 1, 0.9, 0.43, 1)
    box(fabric, -3 + i * 0.92, 1, 0.6, 0.9, 0.66, 0.26)
  }
  box(wood, -1.6, 0.62, 2, 2, 0.1, 0.55)
  box(dark, -1.6, 0.47, 2, 1.15, 0.3, 0.3)
  for (const x of [-7, -2, 1, 6]) {
    const point = new T.PointLight(0xff972e, 20, 7)
    point.position.set(x, 2.3, -1.35)
    group.add(point)
  }
  for (const x of [4.7, 6.5, 8.3]) {
    const accent = new T.PointLight(0xffaa51, 2.4, 3)
    accent.position.set(x, 0.47, 3.44)
    group.add(accent)
  }
  // Pool terrace
  for (let i = -6; i < 7; i++)
    for (let j = 0; j < 7; j++) {
      if (i >= -4 && i < 4 && j >= 1 && j < 5) continue
      box(tile, 2 * i + 1, -0.086, 5.5 + j * 2, 1.992, 0.15, 1.992)
    }
  const water = new Reflector(new T.PlaneGeometry(16, 8), {
    textureWidth: 1280,
    textureHeight: 640,
    multisample: 0,
    shader: poolShader(Reflector.ReflectorShader),
  })
  water.rotation.x = -Math.PI / 2
  water.position.set(0, -0.035, 10.5)
  group.add(water)
  // Date palms with individual leaflets
  function palm(x, z, h, lean) {
    const top = V(x + lean, h, z)
    for (let j = 0; j < 48; j++) {
      const base = (k) => V(x + lean * (2 * k - k * k), h * k - 0.16, z)
      rod(
        rock,
        base(j / 48),
        base((j + 1) / 48),
        0.24 - j * 0.002,
        0.2 - j * 0.002,
      )
    }
    for (let j = 0; j < 33; j++) {
      const a = j * 2.4,
        dir = V(Math.cos(a), 0, Math.sin(a)),
        side = V(-dir.z, 0, dir.x)
      const l = (2.4 + random() * 1.45) * Math.min(1, 0.29 + j * 0.09)
      const pos = (t) =>
        top
          .clone()
          .addScaledVector(dir, t * l)
          .add(V(0, (4.4 - j * 0.103) * t - 3.5 * t * t, 0))
      for (let k = 0; k < 9; k++)
        rod(
          green,
          pos(k / 9),
          pos((k + 1) / 9),
          0.049 - k * 0.005,
          0.044 - k * 0.005,
        )
      const verts = []
      for (let k = 1; k < 44; k++)
        for (const sign of [-1, 1]) {
          const t = (k + random()) / 45
          const len = (0.48 + random() * 0.45) * Math.sin(t * 2.85 + 0.29)
          const end = pos(t)
            .addScaledVector(side, sign * len * 0.51)
            .addScaledVector(dir, 0.39)
            .add(V(0, -len, 0))
          for (const p of [pos(t), pos(t + 0.036), end])
            verts.push(...p.toArray())
        }
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
      g.computeVertexNormals()
      g.setAttribute(
        'uv',
        new T.Float32BufferAttribute(
          new Float32Array((verts.length / 3) * 2),
          2,
        ),
      )
      add(g, j % 4 ? green : leaf, 0, 0, 0)
    }
  }
  palm(-10, 4, 7.4, -0.48)
  palm(-12, 1, 5.6, 0.5)
  palm(10.55, 1, 7.15, 0.25)
  palm(12, -4, 6.7, 0.4)
  for (let i = 0; i < 190; i++) {
    const x = (random() < 0.5 ? -1 : 1) * (10.2 + random() * 14),
      z = random() * 21 - 9
    const s = random() ** 2 * 1.1 + 0.16
    add(
      new T.DodecahedronGeometry(s * 0.63),
      rock,
      x,
      -0.19,
      z,
      random(),
      random(),
    )
    for (let k = 0; k < 18; k++) {
      const a = k * 2.4 + random() * 0.35
      rod(
        k % 3 ? leaf : green,
        V(x, 0, z),
        V(
          x + (Math.cos(a) * s * k) / 14,
          s * (1.34 - k * 0.06 + random() * 0.35),
          z + (Math.sin(a) * s * k) / 14,
        ),
        s * 0.092,
        0,
      )
    }
  }
  for (const [m, parts] of batches) {
    const mesh = new T.Mesh(mergeGeometries(parts), m)
    mesh.castShadow = m !== glass && m !== glow
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}
