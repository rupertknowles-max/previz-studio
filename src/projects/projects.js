import { cameraLibrary } from '../camera/storage.js'
import { request } from '../bridge.js'

const $ = (selector) => document.querySelector(selector)
const local = ['127.0.0.1', 'localhost'].includes(location.hostname)
const vector = (v, n) =>
  Array.isArray(v) && v.length === n && v.every(Number.isFinite)

function framing(v) {
  if (
    !vector(v?.position, 3) ||
    !Number.isFinite(v.lens) ||
    v.lens < 1 ||
    v.lens > 500 ||
    typeof v.aspect !== 'string' ||
    !/^\d+(\.\d+)?:\d+(\.\d+)?$/.test(v.aspect)
  )
    return false
  const [w, h] = v.aspect.split(':')
  return w / h >= 0.5 && w / h <= 3
}

function controls(record) {
  return (
    record &&
    typeof record === 'object' &&
    !Array.isArray(record) &&
    Object.values(record).every(
      (v) => typeof v === 'string' || typeof v === 'boolean',
    )
  )
}

export function validateProject(data) {
  const pose = data?.settings?.pose
  const cameras = data?.cameras
  const invalid = Error(
    'Invalid project file. Choose a PreViz Studio .previz.json file.',
  )
  if (
    data?.format !== 'PreViz Studio' ||
    data.version !== 1 ||
    typeof data.model?.name !== 'string' ||
    !controls(data.settings?.fields) ||
    !controls(data.settings.viewer) ||
    !framing(pose) ||
    !vector(pose.rotation, 4) ||
    Math.abs(Math.hypot(...pose.rotation) - 1) > 1e-6 ||
    !Array.isArray(cameras?.views) ||
    !Number.isSafeInteger(cameras.next) ||
    cameras.next < 1
  )
    throw invalid
  const ids = new Set()
  const numbers = new Set()
  for (const view of cameras.views) {
    if (
      !framing(view) ||
      !Array.isArray(view.rotation) ||
      view.rotation[3] !== 'YXZ' ||
      !vector(view.rotation.slice(0, 3), 3) ||
      !Number.isSafeInteger(view.number) ||
      view.number < 1 ||
      view.number >= cameras.next ||
      numbers.has(view.number) ||
      !view.id ||
      typeof view.id !== 'string' ||
      ids.has(view.id) ||
      typeof view.image !== 'string' ||
      !/^data:image\/(jpeg|png|gif|webp);base64,/.test(view.image) ||
      typeof (view.name ?? '') !== 'string' ||
      typeof (view.notes ?? '') !== 'string'
    )
      throw invalid
    ids.add(view.id)
    numbers.add(view.number)
  }
  return data
}

function confirmRestore(file, target) {
  const dialog = $('#restoreProject')
  const other =
    file.model.sha256 !== target.model.sha256 ||
    (!file.model.sha256 && file.model.name !== target.model.name)
  $('#restoreMessage').textContent =
    (other
      ? 'Different model. Check framing after applying these shots. '
      : '') +
    'Restore ' +
    file.cameras.views.length +
    ' cameras from “' +
    file.model.name +
    '” onto “' +
    target.model.name +
    '”? This replaces the current cameras and settings. ' +
    (local
      ? 'A backup will be saved first.'
      : 'A backup download will start first.')
  $('#confirmRestore').onclick = () => dialog.close('restore')
  $('#cancelRestore').onclick = () => dialog.close('cancel')
  dialog.returnValue = ''
  return new Promise((resolve) => {
    dialog.onclose = () => resolve(dialog.returnValue === 'restore')
    dialog.showModal()
  })
}

export function projectFiles({
  prefs,
  current,
  restored,
  setBusy,
  notify,
  download,
}) {
  const status = $('#projectStatus')
  function snapshot({ subject, library }) {
    if (!library.next || !$('#cameraWarning').hidden)
      throw Error('Retry loading cameras before saving.')
    return validateProject({
      format: 'PreViz Studio',
      version: 1,
      savedAt: new Date().toISOString(),
      model: {
        name: subject.modelName ?? 'Desert House',
        sha256: subject.fingerprint ?? null,
      },
      settings: prefs.project(),
      cameras: {
        next: library.next,
        views: library.views.map(({ id, number, name, notes, position, rotation, lens, aspect, image }) => ({
          id, number, name, notes, position, rotation, lens, aspect, image,
        })),
      },
    })
  }
  async function write(data, backup = false) {
    if (local) {
      const result = await request(
        '/api/projects' + (backup ? '?backup=true' : ''),
        JSON.stringify(data),
      )
      return 'Saved to ' + result.path
    }
    const name = data.model.name.replace(/[^\p{L}\p{N}_-]/gu, '-').slice(0, 40)
    download(
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      name + (backup ? '-backup' : '') + '.previz.json',
    )
    return 'Project download started.'
  }
  async function run(file) {
    setBusy(true)
    try {
      const state = current()
      const before = snapshot(state)
      if (file) {
        const project = validateProject(JSON.parse(await file.text()))
        if (!(await confirmRestore(project, before))) return
        await write(before, true)
        const data = await cameraLibrary(state.sceneKey, {
          type: 'restore',
          expected: state.library,
          replacement: project.cameras,
        })
        restored(data)
        prefs.applyProject(project.settings)
        status.textContent =
          'Restored ' + file.name + '. Check framing before rendering.'
      } else status.textContent = await write(before)
    } catch (error) {
      status.textContent =
        error instanceof SyntaxError
          ? 'Could not read this JSON file.'
          : error.message
      notify(status.textContent)
    } finally {
      setBusy(false)
    }
  }
  $('#saveProject').onclick = () => run()
  $('#openProject').onclick = () => $('#projectFile').click()
  $('#projectFile').onchange = (event) => {
    const file = event.target.files[0]
    event.target.value = ''
    if (file) run(file)
  }
}
