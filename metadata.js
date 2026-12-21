import * as T from 'three'
import { version } from './package.json'
import { environment } from './settings.js'

const $ = (selector) => document.querySelector(selector)
const degrees = T.MathUtils.radToDeg
const zUp = ([x, y, z]) => [x, -z, y]

export const defaultName = (number) =>
  'Camera ' + String(number).padStart(2, '0')

export async function fingerprint(buffer) {
  if (!crypto.subtle) return null
  const hash = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
}

export function dimensions(edge, aspect) {
  return [
    Math.round(edge * Math.min(1, aspect)),
    Math.round(edge / Math.max(1, aspect)),
  ]
}

export function shotParams(subject, view, ratio, config, light) {
  const position = subject.worldToLocal(
    new T.Vector3().fromArray(view.position),
  )
  const angles = new T.Euler().fromArray(view.rotation)
  const rotation = new T.Quaternion().setFromEuler(angles)
  const modelName = subject.modelName ?? 'Desert House'
  const cameraName = view.number ? view.name || defaultName(view.number) : null
  const params = {
    modelName,
    ...(view.number && cameraName !== defaultName(view.number)
      ? { number: view.number, cameraName }
      : {}),
    position: position.toArray(),
    rotation: rotation.toArray(),
    lens: view.lens,
    ratio,
    scale: subject.scale.x,
    ...light,
    resolution: config.resolution,
    samples: config.samples,
    denoise: config.denoise,
    originalLighting: config.original,
  }
  if (!$('#saveMetadata').checked) return params

  const matrix = new T.Matrix4()
    .makeRotationX(Math.PI / 2)
    .multiply(
      new T.Matrix4().compose(position, rotation, new T.Vector3(1, 1, 1)),
    )
  const fov = (size) => degrees(2 * Math.atan(size / (2 * view.lens)))
  const [width, height] = dimensions(config.resolution, ratio)
  const cycles = config.style === 'cycles'
  const lit = !['flat', 'depth'].includes(config.style)
  params.metadata = {
    schemaVersion: 1,
    application: 'PreViz Studio',
    version,
    id: crypto.randomUUID?.() ?? T.MathUtils.generateUUID(),
    submittedAt: new Date().toISOString(),
    source: { name: modelName, sha256: subject.fingerprint ?? null },
    camera: {
      id: view.id ?? null,
      number: view.number ?? null,
      name: cameraName,
      notes: view.notes ?? '',
      coordinates: 'Blender XYZ, Z up, scene units',
      position: zUp(params.position),
      yawDegrees: degrees(angles.y),
      pitchDegrees: degrees(angles.x),
      rollDegrees: degrees(angles.z),
      cameraToWorldColumnMajor: matrix.toArray(),
      lensMm: view.lens,
      sensorWidthMm: 36,
      effectiveSensorHeightMm: 36 / ratio,
      horizontalFovDegrees: fov(36),
      verticalFovDegrees: fov(36 / ratio),
    },
    composition: {
      aspectRatio: view.aspect,
      width,
      height,
      viewportOverlays: {
        enabled: !$('#matte').hidden,
        guide: $('#guide').value,
        frameMask: $('#mask').value,
        safeAreas: $('#safe').checked,
        viewfinder: $('#finder').checked,
      },
    },
    lighting: !lit
      ? { mode: 'unlit' }
      : config.original
        ? { mode: 'Blender scene' }
        : {
            mode: 'PreViz Studio',
            timeOfDay: $('output').value,
            ...environment(),
            sunDirectionXYZ: zUp(light.direction),
            energy: light.energy,
            sunColor: light.sunColor,
            skyColor: light.skyColor,
            ambient: light.ambient,
          },
    colour:
      lit && !cycles
        ? {
            toneMapping: 'AgX',
            exposureEV: config.exposure,
            contrast: config.contrast,
            ambientOcclusion: config.ao,
          }
        : null,
    render: {
      style: config.style,
      longEdge: config.resolution,
      ...(cycles
        ? {
            samples: config.samples,
            quality: $('#quality').selectedOptions[0].text.split(' ·')[0],
          }
        : {}),
      ...(config.style === 'depth' ? { depthLimit: config.range } : {}),
    },
  }
  return params
}
