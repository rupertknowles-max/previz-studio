import { action, lite, localService } from '../edition.js'
import * as T from 'three'
import { request, job, showConnectionHelp } from '../bridge.js'
import { $, download, notify, progress } from '../ui/dom.js'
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

  function startPreviews(views, styles, config) {
    const frames = {}
    const cameraNames = {}
    for (const view of views) {
      if (view.name) cameraNames[view.number] = view.name
      for (const style of styles) {
        frames[view.number + '-' + style] =
          shot(view, {
            ...config,
            style,
          }).metadata ?? null
      }
    }
    return request(
      '/api/guides',
      JSON.stringify({
        modelName: state.subject.modelName,
        frames,
        cameraNames,
      }),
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
  async function batchPreviews(info) {
    const config = state.config
    const views = [...state.library.views].sort((a, b) => a.number - b.number)
    const styles = config.all
      ? ['viewport', 'clay', 'flat', 'depth']
      : [config.style]
    const total = views.length * styles.length
    info.textContent = 'Keep this tab open until the batch finishes.'
    const { id, output } = await startPreviews(views, styles, config)
    let saved = 0
    const failed = []
    for (const view of views) {
      for (const style of styles) {
        progress(
          saved +
            failed.length +
            1 +
            '/' +
            total +
            ' · Camera ' +
            view.number +
            ' · ' +
            style,
        )
        try {
          const blob = await capture(view, { ...config, style })
          await request(
            '/api/guides/' + id + '/' + view.number + '/' + style,
            blob,
          )
          saved++
        } catch (error) {
          failed.push(view.number + ' ' + style)
          console.error(error)
          if (
            showConnectionHelp(error) ||
            renderer.getContext().isContextLost()
          )
            throw Error(
              error.message + ' Saved ' + saved + ' PNGs to ' + output,
            )
        }
      }
    }
    return { total, failed, output }
  }
  async function batchCycles(info) {
    const config = state.config
    const shots = state.library.views.map((view) => ({
      number: view.number,
      ...shot(view, config),
    }))
    info.textContent = 'Rendering saved cameras in number order…'
    progress('Sending cameras to Blender')
    return job(
      '/api/batch/' + state.subject.sourceId,
      JSON.stringify(shots),
      progress,
    )
  }

  if (!lite) $('#batch').onclick = runBatch
  async function runBatch() {
    const info = $('#batchInfo')
    setBusy(true)
    try {
      const { total, failed, output } = await (state.config.style === 'cycles'
        ? batchCycles(info)
        : batchPreviews(info))
      const summary =
        'Saved ' + (total - failed.length) + ' of ' + total + ' PNGs'
      info.textContent =
        summary +
        ' to ' +
        output +
        (failed.length ? ' · Failed cameras ' + failed.join(', ') : '')
      notify(summary + ' · See Cameras for details')
    } catch (error) {
      info.textContent = error.message
      if (!showConnectionHelp(error)) notify(error.message)
    } finally {
      progress()
      setBusy(false)
    }
  }

  async function renderCycles(params) {
    progress('Sending camera to Blender')
    const result = await job(
      '/api/render/' + state.subject.sourceId,
      JSON.stringify(params),
      progress,
    )
    $('#still').src = result.url
    await $('#still').decode()
    $('#download').href = result.url
    $('#download').download = result.filename
    $('#details').textContent =
      result.size.join(' × ') +
      ' · ' +
      params.lens +
      ' mm · Saved to ' +
      renderPath(result.output)
    $('dialog[open]')?.close()
    $('#result').showModal()
  }
  function renderPath(output) {
    return output.split(/[\\/]/).slice(-3).join('/')
  }

  async function savePreview(blob, params, style) {
    const { modelName, metadata, number = 0, cameraName } = params
    if (localService) {
      const health = await request('/api/health').catch(() => null)
      if (health?.exports) {
        const { id, output } = await request(
          '/api/guides',
          JSON.stringify({
            modelName,
            frames: { [number + '-' + style]: metadata ?? null },
            cameraNames: { [number]: cameraName },
          }),
        )
        await request('/api/guides/' + id + '/' + number + '/' + style, blob)
        notify('Saved to ' + renderPath(output))
        return
      }
    }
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
    notify(
      lite
        ? 'Capture download started.'
        : 'Browser download · Local render folders unavailable',
    )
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
    label.textContent = lite ? 'Capturing…' : 'Rendering…'
    try {
      const config = state.config
      const view = state.view()
      const saved = currentCamera()
      const params = shot(saved ?? view, config)
      if (!lite && config.style === 'cycles') return await renderCycles(params)
      await savePreview(await capture(view, config), params, config.style)
    } catch (error) {
      if (!showConnectionHelp(error)) notify(error.message)
    } finally {
      progress()
      setBusy(false)
      label.textContent = action + ' ' + resolutionName()
    }
  }
}
