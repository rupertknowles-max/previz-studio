import * as T from 'three'
import { verticalFov } from '../src/camera/projection.js'
import { dimensions, shotParams } from '../src/rendering/metadata.js'
import { createStudio } from '../src/state.js'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const cases = []
for (const [ratio, lens] of [
  [2.39, 35],
  [16 / 9, 50],
  [1, 24],
  [9 / 16, 85],
]) {
  const size = dimensions(3840, ratio)
  const camera = new T.PerspectiveCamera(
    verticalFov(lens, ratio),
    ratio,
    0.035,
    850,
  )
  camera.rotation.order = 'YXZ'
  const model = new T.Group()
  model.position.set(-1.3, 0.4, -2.1)
  model.scale.setScalar(0.4)
  model.updateMatrixWorld()
  camera.position.set(3, 1.65, 11).applyMatrix4(model.matrixWorld)
  camera.lookAt(new T.Vector3(-0.45, 2.05, -2).applyMatrix4(model.matrixWorld))
  camera.rotateX(-Math.PI / 360)
  camera.rotateY(Math.PI / 360)
  camera.updateMatrixWorld()
  const points = []
  for (const u of [-0.9, 0, 0.9])
    for (const v of [-0.85, 0, 0.85]) {
      const p = new T.Vector3(u, v, 0.97).unproject(camera)
      model.worldToLocal(p)
      points.push({ xyz: [p.x, -p.z, p.y], uv: [(u + 1) / 2, (v + 1) / 2] })
    }
  const state = createStudio(camera, model)
  state.lens = lens
  state.aspect = ratio + ':1'
  const params = shotParams(
    model,
    state.view(),
    ratio,
    { saveMetadata: false },
    {},
  )
  cases.push({
    size,
    lens: params.lens,
    scale: params.scale,
    position: params.position,
    rotation: params.rotation,
    points,
  })
}
const dir = mkdtempSync(join(tmpdir(), 'stillframe-test-'))
try {
  const path = join(dir, 'shots.json')
  writeFileSync(path, JSON.stringify(cases))
  execFileSync(
    process.env.BLENDER || 'blender',
    [
      '-b',
      '--factory-startup',
      '--python-exit-code',
      '1',
      '-P',
      'tests/project.py',
      '--',
      path,
    ],
    { stdio: 'inherit' },
  )
} finally {
  rmSync(dir, { recursive: true })
}
