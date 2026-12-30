import * as T from 'three'
import { $, download, notify } from '../ui/dom.js'
import { aspectRatio, verticalFov } from '../camera/projection.js'
import { dimensions, shotParams } from './metadata.js'
import { nameLimit } from '../state.js'
export function renderControls(
  state,
  { renderer, preview, canvas, resize, setBusy, resolutionName, currentCamera },
) {
  const { camera } = state
  function shot(view, config) {
    return shotParams(
      state.subject,
      view,
      aspectRatio(view.aspect),
      config,
      state.lightingState,
    )
  }

  // Use a separate camera so navigation and saved views stay untouched.
  function capture(view, config) {
    const aspect = aspectRatio(view.aspect)
    const shot = new T.PerspectiveCamera(
      verticalFov(view.lens, aspect),
      aspect,
      camera.near,
      camera.far,
    )
    shot.position.fromArray(view.position)
    shot.rotation.fromArray(view.rotation)
    const [w, h] = dimensions(config.resolution, aspect)
    try {
      renderer.setSize(w, h, false)
      preview.draw(state.subject, shot, config)
      if (renderer.getContext().isContextLost())
        throw Error('WebGL context lost. Try a lower resolution.')
      return png()
    } finally {
      resize()
    }
  }
  async function savePreview(blob, params, style) {
    const { modelName, metadata, number = 0, cameraName } = params
    const slug = (text) =>
      Array.from(text.normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu, '-'))
        .slice(0, nameLimit)
        .join('')
        .replace(/^-+|-+$/g, '')
    const model = modelName.replace(/\.(glb|blend)$/i, '')
    const suffix = number
      ? '-Camera-' + String(number).padStart(2, '0') + '-' + slug(cameraName)
      : ''
    const tail = '-' + Date.now() + suffix + '-' + style
    const prefix = Array.from(slug(model) || 'Scene')
    const encoder = new TextEncoder()
    while (encoder.encode(prefix.join('') + tail + '.json').length > 255)
      prefix.pop()
    const base = prefix.join('') + tail
    download(blob, base + '.png')
    if (metadata) {
      const json = JSON.stringify(
        { ...metadata, image: base + '.png' },
        null,
        2,
      )
      download(new Blob([json], { type: 'application/json' }), base + '.json')
    }
    notify('Capture download started.')
  }

  async function png() {
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, 'image/png'),
    )
    if (!blob) throw Error('PNG encoding failed')
    return blob
  }
  $('#render').onclick = async () => {
    const label = $('#render span')
    setBusy(true)
    label.textContent = 'Capturing…'
    try {
      const config = state.config
      const view = state.view()
      const saved = currentCamera()
      const params = shot(saved ?? view, config)
      await savePreview(await capture(view, config), params, config.style)
    } catch (error) {
      notify(error.message)
    } finally {
      setBusy(false)
      label.textContent = 'Capture ' + resolutionName()
    }
  }
}
