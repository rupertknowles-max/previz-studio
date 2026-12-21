import { projectFiles } from './projects.js'
import { cameraLibrary, CameraConflict } from './cameras.js'
import { defaultName, dimensions, fingerprint, shotParams } from './metadata.js'
import './style.css'
import { preferences, summaries } from './preferences.js'
import {
  resumeFile,
  recentFiles,
  rememberFile,
  forgetFile,
  pickScene,
  reopen,
} from './recent.js'
import {
  cameraControls,
  environment,
  overlays,
  setupSettings,
} from './settings.js'
import { createPreview, setupSet } from './preview.js'
import { request, job, previewBuffer, showConnectionHelp } from './bridge.js'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  createIcons,
  createElement,
  Bookmark,
  Plus,
  Trash2,
  StickyNote,
  Box,
  ChevronDown,
  ChevronUp,
  Camera,
  Keyboard,
  Aperture,
  MapPin,
  SlidersHorizontal,
  Grid3x3,
  RotateCcw,
  Maximize,
  X,
  Sunrise,
  Sunset,
  Moon,
  Sun,
} from 'lucide'
import { lighting } from './sky.js'
import { buildSet } from './house.js'
const $ = (s) => document.querySelector(s)
const canvas = $('canvas'),
  frame = $('#frame'),
  hour = $('#hour'),
  menu = $('#menu')
for (const [i, icon] of [
  'moon',
  'sunrise',
  'sun',
  'sunset',
  'moon',
].entries()) {
  const button = document.createElement('button')
  button.style.left = i * 25 + '%'
  button.innerHTML = `<i data-lucide="${icon}"></i><span>${String(6 * i).padStart(2, '0')}:00</span>`
  button.title = ['Midnight', 'Sunrise', 'Noon', 'Sunset', 'Midnight'][i]
  button.onclick = () => {
    hour.value = i * 360
    updateTime()
  }
  $('#marks').append(button)
}
createIcons({
  icons: {
    Bookmark,
    Plus,
    Box,
    ChevronDown,
    ChevronUp,
    Camera,
    Keyboard,
    Aperture,
    MapPin,
    SlidersHorizontal,
    Grid3x3,
    RotateCcw,
    Maximize,
    X,
    Sunrise,
    Sunset,
    Moon,
    Sun,
  },
})
const renderer = new T.WebGLRenderer({ canvas, antialias: true })
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFSoftShadowMap
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(45, 2.39, 0.035, 850)
camera.rotation.order = 'YXZ'
const light = lighting(scene),
  house = buildSet()
scene.add(house)
let ratio = 2.39,
  lens = 35,
  dirty = true,
  lightingState,
  subject = house,
  speed = 4
const inspector = $('#inspector')
const preview = createPreview(renderer, scene)
const enableAllPreviews = false
function options() {
  const style = $('#style').value
  return {
    style,
    resolution: +$('#resolution').value,
    samples: +$('#quality').value,
    denoise: $('#denoise').checked,
    original: $('#lightingMode').value === 'original',
    exposure: +$('#exposure').value,
    contrast: +$('#contrast').value / 100,
    ao: $('#ao').checked,
    range: +$('#depthRange').value,
    all:
      enableAllPreviews &&
      !!subject.sourceId &&
      style !== 'cycles' &&
      $('#allGuides').checked,
  }
}
function styleName() {
  return $('#style').selectedOptions[0].text
}
function resolutionName() {
  return $('#resolution').selectedOptions[0].text.split(' ')[0]
}
function updateOptions() {
  const blender = !!subject.sourceId
  if (!blender) $('#lightingMode').value = 'studio'
  $('#style option[value=cycles]').disabled = !blender
  $('#lightingMode option[value=original]').disabled = !blender
  $('#blendHelp').hidden = blender
  if (!blender && $('#style').value === 'cycles') $('#style').value = 'viewport'
  const { style, original, exposure, contrast, range, all } = options()
  const cycles = style === 'cycles'
  $('#render span').textContent = 'Render ' + resolutionName()
  $('#render').title = styleName() + ' · ' + resolutionName() + ' (P)'
  $('#batchSettings').textContent =
    (all ? 'All four previews' : styleName()) +
    ' · ' +
    resolutionName() +
    ' · Edit'
  $('#qualityRow').hidden = $('#denoiseRow').hidden = !cycles
  $('#guidesRow').hidden = !enableAllPreviews || !blender || cycles
  $('#depthControls').hidden = style !== 'depth' && !all
  $('#look').hidden = !all && ['depth', 'flat'].includes(style)
  const sceneLights = !!subject.sourceId && original
  $('#sunSettings').hidden = sceneLights
  $('#sceneHelp').hidden = !sceneLights
  $('#lightingMode').closest('label').hidden = !blender
  $('.time').hidden = sceneLights
  $('#sceneLightNote').hidden = !sceneLights
  $('#modeHelp').textContent = cycles
    ? 'Cycles renders in Blender. Preview adjustments only affect the live view.'
    : style === 'depth'
      ? 'Near objects are white. The depth limit and beyond are black.'
      : style === 'flat'
        ? 'Unlit surface colours and image textures.'
        : original
          ? 'Scene lights are approximated in the preview.'
          : 'Fast PNG capture from the live view.'
  $('label[for=exposure] span').textContent = exposure.toFixed(1) + ' EV'
  $('label[for=contrast] span').textContent = Math.round(contrast * 100) + '%'
  $('label[for=depthRange] span').textContent = range
  updateBatch()
  dirty = true
}
$('#sceneLightNote').onclick = () => {
  $('#lightingMode').value = 'studio'
  updateOptions()
}
for (const id of ['#renderOptions', '#look', '#lightingMode'])
  $(id).oninput = updateOptions
$('#batchSettings').onclick = () => {
  toggleSettings(true)
  $('#renderOptions details').open = true
  $('#style').focus()
}
function draw() {
  preview.draw(subject, camera, options())
}

const syncCamera = cameraControls(
  camera,
  () => subject,
  () => {
    dirty = true
  },
)
function toggleViewer(open) {
  $('#viewerSettings').hidden = !open
  $('#viewerToggle').ariaExpanded = String(open)
  if (open) menu.hidden = true
}
$('#viewerToggle').onclick = () => toggleViewer($('#viewerSettings').hidden)
for (const event of ['pointerdown', 'focusin']) {
  document.addEventListener(event, (e) => {
    if (!$('#viewerSettings').hidden && !e.target.closest('.gridGroup'))
      toggleViewer(false)
  })
}
setupSettings(updateTime, () => {
  prefs.saveViewer()
  overlays(ratio)
  dirty = true
})
function resize() {
  overlays(ratio)
  const { clientWidth: w, clientHeight: h } = $('main')
  const width = Math.min(w, h * ratio),
    height = width / ratio
  frame.style.width = width + 'px'
  frame.style.height = height + 'px'
  const scale = Math.min(devicePixelRatio, 2, 2560 / Math.max(width, height))
  renderer.setSize(width * scale, height * scale, false)
  updateProjection()
}
function updateProjection() {
  camera.aspect = ratio
  camera.fov = (2 * Math.atan(18 / (lens * ratio)) * 180) / Math.PI
  camera.updateProjectionMatrix()
  dirty = true
}
new ResizeObserver(resize).observe($('main'))
function updateTime() {
  const t = +hour.value
  $('output').value = [Math.floor(t / 60), t % 60]
    .map((x) => String(x).padStart(2, '0'))
    .join(':')
  lightingState = light(t / 60, environment())
  dirty = true
}
hour.oninput = updateTime
function reset() {
  speed = 4
  if (subject.shot?.position) {
    camera.position
      .fromArray(subject.shot.position)
      .applyMatrix4(subject.matrix)
    camera.quaternion.fromArray(subject.shot.rotation)
  } else if (subject === house) {
    camera.position.set(13, 3, 26)
    camera.lookAt(-2, 2.15, 0)
  } else {
    const bounds = new T.Box3().setFromObject(subject),
      center = bounds.getCenter(new T.Vector3())
    const dist =
      (bounds.getSize(new T.Vector3()).length() * 0.56) /
      Math.sin(Math.min((camera.fov * Math.PI) / 360, Math.atan(18 / lens)))
    camera.position
      .copy(center)
      .addScaledVector(new T.Vector3(0.4, 0.23, 1).normalize(), dist)
    camera.lookAt(center)
  }
  dirty = true
}
resize()
reset()
updateTime()
let timer
function notify(message) {
  clearTimeout(timer)
  $('#toast').hidden = false
  $('#toast').textContent = message
  timer = setTimeout(() => ($('#toast').hidden = true), 3500)
}
function popup(id, items, current, select) {
  const trigger = $(id)
  trigger.onclick = (event) => {
    if (!menu.hidden && menu.anchor === trigger) {
      menu.hidden = true
      return
    }
    menu.replaceChildren()
    menu.anchor = trigger
    for (const item of items) {
      const b = document.createElement('button')
      b.textContent = item
      if (item === current()) b.className = 'selected'
      b.onclick = (event) => {
        menu.hidden = true
        if (!event.detail) trigger.focus()
        select(item)
      }
      menu.append(b)
    }
    if (id === '#scene') appendRecent()
    const rect = trigger.getBoundingClientRect()
    const below = rect.top < innerHeight / 2
    const available = below ? innerHeight - rect.bottom : rect.top
    menu.style.maxHeight = Math.min(innerHeight * 0.6, available - 14) + 'px'
    menu.hidden = false
    menu.style.left =
      Math.min(rect.left, innerWidth - menu.offsetWidth - 6) + 'px'
    menu.style.top =
      (below ? rect.bottom + 8 : rect.top - menu.offsetHeight - 8) + 'px'
    if (!event.detail && id !== '#scene')
      (menu.querySelector('.selected') ?? menu.firstElementChild).focus()
  }
}
menu.onkeydown = (event) => {
  if (menu.anchor === $('#scene')) return
  if (event.key === 'Escape') menu.anchor.focus()
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  event.preventDefault()
  event.stopPropagation()
  const next =
    event.key === 'ArrowDown'
      ? event.target.nextElementSibling
      : event.target.previousElementSibling
  next?.focus()
}
document.addEventListener('pointerdown', (e) => {
  if (!menu.contains(e.target) && !menu.anchor?.contains(e.target))
    menu.hidden = true
})
const aspectLabel = () => $('#ratio').value
function aspectRatio(aspect) {
  const [a, b] = aspect.split(':')
  return a / b
}
function setFraming(mm, aspect) {
  lens = mm
  $('#lens span').textContent = lens + ' mm'
  $('#ratio span').textContent = $('#ratio').value = aspect
  const next = aspectRatio(aspect)
  if (next === ratio) return updateProjection()
  ratio = next
  resize()
}
popup(
  '#lens',
  [14, 18, 24, 28, 35, 50, 65, 85, 100, 135].map((n) => n + ' mm'),
  () => lens + ' mm',
  (s) => setFraming(parseInt(s), aspectLabel()),
)
const aspects = ['2.39:1', '2:1', '1.85:1', '16:9', '3:2', '4:3', '1:1', '9:16']
popup('#ratio', aspects, aspectLabel, (aspect) => setFraming(lens, aspect))

// Lock to the first drag direction so diagonal movement doesn't change speed.
function scrubPresets(button, read, change) {
  let drag,
    dragged = false
  button.onpointerdown = (event) => {
    if (!event.isPrimary || event.button !== 0) return
    dragged = false
    button.setPointerCapture(event.pointerId)
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      start: read(),
    }
  }
  button.onpointermove = (event) => {
    if (event.pointerId !== drag?.id) return
    const dx = event.clientX - drag.x
    const dy = drag.y - event.clientY
    if (!drag.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 4) return
      dragged = true
      drag.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y'
      menu.hidden = true
    }
    change(drag.start, drag.axis === 'x' ? dx : dy)
  }
  button.onlostpointercapture = (event) => {
    if (event.pointerId === drag?.id) drag = null
  }
  // Suppress the click following a drag, while allowing keyboard activation.
  button.addEventListener(
    'click',
    (event) => {
      if (dragged && event.detail) event.stopImmediatePropagation()
    },
    true,
  )
}

scrubPresets(
  $('#lens'),
  () => lens,
  (start, distance) => {
    const mm = T.MathUtils.clamp(start + Math.round(distance / 2), 14, 135)
    if (mm !== lens) setFraming(mm, aspectLabel())
  },
)
scrubPresets(
  $('#ratio'),
  () => aspects.indexOf(aspectLabel()),
  (start, distance) => {
    // The menu runs widest to narrowest. Dragging right or up widens the frame.
    const index = T.MathUtils.clamp(
      start - Math.round(distance / 18),
      0,
      aspects.length - 1,
    )
    if (aspects[index] !== aspectLabel()) setFraming(lens, aspects[index])
  },
)

const sidebar = $('#shots'),
  list = $('#list')
let library = { views: [] },
  sceneKey,
  selectedCamera
const changes =
  typeof BroadcastChannel === 'function'
    ? new BroadcastChannel('previz.cameras')
    : null

function displayLibrary(data) {
  const unchanged =
    library.next === data.next &&
    library.views.length === data.views.length &&
    library.views.every(
      (view, i) =>
        view.id === data.views[i].id &&
        view.revision === data.views[i].revision,
    )
  library = data
  // Older session preferences selected the camera by its sequence number.
  if (typeof selectedCamera === 'number')
    selectedCamera = library.views.find((v) => v.number === selectedCamera)?.id
  $('#cameraWarning').hidden = true
  $('#save').disabled = $('#scene').disabled
  if (unchanged) {
    $('#empty').hidden = library.views.length > 0
    markCurrent()
  } else showViews()
}

async function refreshLibrary() {
  const scene = sceneKey
  if (!scene) return
  try {
    const data = await cameraLibrary(scene)
    if (scene === sceneKey) displayLibrary(data)
  } catch (error) {
    if (scene !== sceneKey) return
    console.error(error)
    $('#cameraWarning').hidden = false
    $('#save').disabled = true
    $('#empty').hidden = true
    notify('Could not load saved cameras. Open Cameras to retry.')
  }
}

function openLibrary(id) {
  sceneKey = id
  library = { views: [] }
  showViews()
  return refreshLibrary()
}
$('#retryCameras').onclick = refreshLibrary
if (changes)
  changes.onmessage = ({ data }) => {
    if (data === sceneKey) refreshLibrary()
  }
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshLibrary()
})

async function commitCamera(dialog, type, view) {
  const form = dialog.querySelector('form')
  const message = form.querySelector('.cameraError')
  const scene = sceneKey
  form.inert = true
  dialog.oncancel = (event) => event.preventDefault()
  message.textContent = ''
  let result
  try {
    result = await cameraLibrary(scene, { type, view })
  } catch (error) {
    if (error instanceof CameraConflict) {
      message.textContent = error.message
      await refreshLibrary()
    } else {
      console.error(error)
      message.textContent =
        'Changes were not saved. Check browser storage and try again.'
    }
    return
  } finally {
    form.inert = false
    dialog.oncancel = null
  }
  if (result.saved) selectedCamera = result.saved.id
  if (type === 'delete' && selectedCamera === view.id)
    selectedCamera = undefined
  displayLibrary(result)
  if (type !== 'edit') prefs.save()
  dialog.close()
  changes?.postMessage(scene)
  if (type === 'create') {
    list.scrollTop = 0
    toggleSidebar(true)
  }
}
const panelKey = 'stillframe.panel.v1'
function rememberPanel() {
  try {
    localStorage.setItem(
      panelKey,
      !inspector.hidden ? 'adjust' : !sidebar.hidden ? 'cameras' : 'closed',
    )
  } catch {}
}
function toggleSettings(open) {
  menu.hidden = true
  if (open) toggleSidebar(false)
  inspector.hidden = !open
  if (open) inspector.scrollTop = 0
  $('#adjust').ariaExpanded = String(open)
  rememberPanel()
}
$('#adjust').onclick = () => toggleSettings(inspector.hidden)
$('#hideSettings').onclick = () => toggleSettings(false)
function toggleSidebar(open) {
  if (open) toggleSettings(false)
  menu.hidden = true
  sidebar.hidden = !open
  if (open) markCurrent()
  $('#cameras').ariaExpanded = String(open)
  rememberPanel()
}
$('#cameras').onclick = () => toggleSidebar(sidebar.hidden)
$('#dismiss').onclick = () => toggleSidebar(false)
function thumbnail() {
  const thumb = document.createElement('canvas')
  thumb.width = 192
  thumb.height = 120
  const w = Math.min(192, 120 * ratio),
    h = w / ratio
  // Read WebGL immediately, before the browser clears its drawing buffer.
  draw()
  thumb.getContext('2d').drawImage(canvas, (192 - w) / 2, (120 - h) / 2, w, h)
  return thumb.toDataURL('image/jpeg', 0.8)
}
const nameLimit = 40
const editor = $('#cameraEditor')
const deletion = $('#deleteCamera')
for (const dialog of [editor, deletion]) {
  dialog.querySelector('.cancel').onclick = () => dialog.close()
  dialog.onclose = () => {
    if (!dialog.open) dialog.querySelector('form').onsubmit = null
  }
}

function editCamera(view, creating = false) {
  editor.querySelector('.cameraError').textContent = ''
  const name = $('#cameraName')
  const notes = $('#cameraNotes')
  $('#cameraEditorTitle').textContent = creating
    ? 'Save current view'
    : 'Edit camera'
  $('#saveCamera').textContent = creating ? 'Save view' : 'Save changes'
  name.placeholder = defaultName(view.number)
  name.value = view.name || name.placeholder
  notes.value = view.notes ?? ''
  function validateName() {
    const text = name.value.normalize('NFC').trim()
    const length = Array.from(text).length
    const allowed = /^[\p{L}\p{N} _-]*$/u.test(text)
    let error = ''
    if (length > nameLimit)
      error = 'Shorten the name to ' + nameLimit + ' characters or fewer.'
    else if (!allowed)
      error = 'Use only letters, numbers, spaces, hyphens and underscores.'
    else if (text && !/[\p{L}\p{N}]/u.test(text))
      error = 'Include a letter or number.'
    $('#nameCount').textContent = length + ' / ' + nameLimit
    $('#nameHelp').textContent =
      error || 'Letters, numbers, spaces, hyphens and underscores.'
    name.setAttribute('aria-invalid', String(Boolean(error)))
    $('#saveCamera').disabled = Boolean(error)
    return error ? null : text || defaultName(view.number)
  }
  name.oninput = validateName
  validateName()
  editor.querySelector('form').onsubmit = (event) => {
    event.preventDefault()
    const validName = validateName()
    if (!validName) return
    // Another tab can allocate the suggested number while this dialog is open.
    const automatic = creating && validName === defaultName(view.number)
    commitCamera(editor, creating ? 'create' : 'edit', {
      ...view,
      name: automatic ? null : validName,
      notes: notes.value,
    })
  }
  editor.showModal()
  if (creating) name.select()
  else notes.focus()
}

$('#save').onclick = () => {
  menu.hidden = true
  editCamera(
    {
      number: library.next,
      position: camera.position.toArray(),
      rotation: camera.rotation.toArray(),
      lens,
      aspect: aspectLabel(),
      image: thumbnail(),
    },
    true,
  )
}

function confirmDelete(view, name) {
  deletion.querySelector('.cameraError').textContent = ''
  $('#deleteMessage').textContent =
    'Delete “' + name + '” and its notes? Saved renders will be kept.'
  deletion.querySelector('form').onsubmit = (event) => {
    event.preventDefault()
    commitCamera(deletion, 'delete', view)
  }
  deletion.showModal()
}

const savedAngles = new T.Euler()
const savedOrientation = new T.Quaternion()
function currentCamera() {
  // Equivalent Euler angles can differ by a full turn after session restore.
  // Both signs of a unit quaternion represent the same orientation.
  function matches(v) {
    if (v.lens !== lens || v.aspect !== aspectLabel()) return false
    if (
      v.position.some(
        (x, i) => Math.abs(camera.position.getComponent(i) - x) >= 1e-9,
      )
    )
      return false
    savedOrientation.setFromEuler(savedAngles.fromArray(v.rotation))
    return 1 - Math.abs(camera.quaternion.dot(savedOrientation)) < 1e-12
  }
  const selected = library.views.find((v) => v.id === selectedCamera)
  if (selected && matches(selected)) return selected
  return library.views.find(matches)
}
function markCurrent() {
  const current = currentCamera()
  for (const [i, v] of library.views.entries()) {
    const match = v === current
    const button = list.children[i].firstElementChild
    if (button.ariaCurrent !== String(match)) button.ariaCurrent = String(match)
  }
}
function updateBatch() {
  const count = library.views.length
  $('#batch').disabled = !count || $('#render').disabled
  $('#batch').textContent =
    'Render all · ' + resolutionName() + ' (' + count + ')'
}
function showViews() {
  updateBatch()
  list.replaceChildren()
  $('#empty').hidden = library.views.length > 0
  for (const view of library.views) {
    const row = $('#shot').content.firstElementChild.cloneNode(true)
    const name = view.name || defaultName(view.number)
    row.querySelector('img').src = view.image
    row.querySelector('.cameraName').textContent = name
    row.querySelector('.recall').title = name
    row.querySelector('small').textContent = view.lens + ' mm · ' + view.aspect
    const edit = row.querySelector('.editNotes')
    edit.append(createElement(StickyNote))
    edit.classList.toggle('hasNotes', Boolean(view.notes?.trim()))
    edit.ariaLabel = edit.title = 'Edit name and notes for ' + name
    edit.disabled = $('#scene').disabled
    edit.onclick = () => editCamera(view)
    row.querySelector('.recall').onclick = () => {
      selectedCamera = view.id
      camera.position.fromArray(view.position)
      camera.rotation.fromArray(view.rotation)
      setFraming(view.lens, view.aspect)
      prefs.save()
      if (matchMedia('(max-width:800px)').matches) toggleSidebar(false)
    }
    const remove = row.querySelector('.remove')
    remove.replaceChildren(createElement(Trash2))
    remove.ariaLabel = remove.title = 'Delete ' + name
    remove.disabled = $('#scene').disabled
    remove.onclick = () => confirmDelete(view, name)
    list.append(row)
  }
  markCurrent()
}
const prefs = preferences({
  refresh() {
    setFraming(lens, aspectLabel())
    updateTime()
    updateOptions()
    overlays(ratio)
  },
  getPose: () => ({
    selectedCamera,
    position: camera.position.toArray(),
    rotation: camera.quaternion.toArray(),
    lens,
    aspect: aspectLabel(),
  }),
  restorePose(pose) {
    selectedCamera = pose?.selectedCamera
    const valid = (a, length) =>
      Array.isArray(a) && a.length === length && a.every(Number.isFinite)
    if (
      valid(pose?.position, 3) &&
      valid(pose?.rotation, 4) &&
      Number.isFinite(pose.lens) &&
      pose.lens >= 1 &&
      pose.lens <= 500 &&
      typeof pose.aspect === 'string' &&
      aspectRatio(pose.aspect) >= 0.5 &&
      aspectRatio(pose.aspect) <= 3
    ) {
      camera.position.fromArray(pose.position)
      camera.quaternion.fromArray(pose.rotation)
      setFraming(pose.lens, pose.aspect)
    } else {
      setFraming(35, '2.39:1')
      reset()
    }
  },
  warn: notify,
})
function sceneDefaults(id, demo = false) {
  const lights = !!subject.shot?.lights?.length
  prefs.load(id, {
    resolution: subject.sourceId ? '1920' : '3840',
    depthRange: subject === house ? '60' : '12',
    lightingMode: 'studio',
    exposure: lights ? '-1' : '0',
    hour: demo ? '840' : '1050',
  })
  inspector.scrollTop = 0
}
sceneDefaults('house')
function releaseScene(id) {
  if (id)
    request('/api/scenes/' + id + '/release', '{}', true).catch(console.warn)
}
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) releaseScene(subject.sourceId)
})

function switchSet(obj, name, id = 'house', demo = false) {
  const old = subject
  prefs.save()
  const sky = scene.getObjectByName('Desert sky')
  sky.visible = obj === house || !!obj.sourceId
  sky.material.uniforms.desert.value = obj === house
  scene.background = sky.visible ? null : new T.Color(0x282a30)
  scene.remove(subject)
  scene.add(obj)
  subject = obj
  $('#batchPanel').hidden = !obj.sourceId
  preview.clear()
  $('#batchInfo').textContent = 'Saves PNGs to the project’s Renders folder.'
  sceneDefaults(id, demo)
  $('#projectStatus').textContent =
    'Save cameras and settings to a .previz.json file. Keep the model separately.'
  const ready = openLibrary(id)
  $('#name').textContent = name
  if (old !== house && old !== obj) {
    releaseScene(old.sourceId)
    old.traverse((o) => {
      o.geometry?.dispose()
      for (const m of [o.material].flat().filter(Boolean)) {
        for (const v of Object.values(m)) if (v?.isTexture) v.dispose()
        m.dispose()
      }
    })
  }
  return ready
}
function progress(text) {
  $('#progress').hidden = !text
  $('#progress').textContent = text || ''
}
let recent = []
async function refreshRecent() {
  recent = await recentFiles()
}
const lastSceneKey = 'stillframe.lastScene.v1'
function rememberScene(id) {
  try {
    localStorage.setItem(lastSceneKey, id)
  } catch {
    notify('This browser could not remember the last scene.')
  }
}
async function resumeScene() {
  setBusy(true)
  try {
    await openLibrary('house')
    const panel = localStorage.getItem(panelKey)
    if (panel === 'adjust') toggleSettings(true)
    if (panel === 'cameras') toggleSidebar(true)
    const last = localStorage.getItem(lastSceneKey)
    await refreshRecent().catch(() => {})
    if (last === 'house') return
    if (last === 'courtyard') return await loadSet()
    // Before session restore was added, only the recent list was recorded.
    const item = last ? recent.find((entry) => entry.id === last) : recent[0]
    if (!item) return
    progress('Restoring ' + item.name)
    const file = await resumeFile(item)
    await loadSet(file, item.handle, item, true)
  } catch (error) {
    notify(error.message || 'Choose your model from Recent files to reopen it.')
  } finally {
    progress()
    setBusy(false)
  }
}
function reconnect(item, error) {
  const dialog = $('#reconnect')
  const reason =
    error.name === 'NotFoundError'
      ? 'The original may have moved.'
      : error.message
  dialog.querySelector('p').textContent =
    'Could not open ' +
    item.name +
    '. ' +
    reason +
    ' Choose the original file to reconnect it.'
  $('#locateFile').onclick = () => {
    dialog.close()
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = /\.blend$/i.test(item.name) ? '.blend' : '.glb'
    const connect = (file, handle) => loadSet(file, handle, { id: item.id })
    input.onchange = () => {
      if (input.files[0]) connect(input.files[0])
    }
    pickScene(input.accept, input, connect)
  }
  dialog.showModal()
}
function appendRecent() {
  if (!recent.length) return
  const title = document.createElement('div')
  title.className = 'recentHeading'
  title.textContent = 'Recent files'
  menu.append(title)
  for (const item of recent) {
    const row = document.createElement('div')
    row.className = 'recentFile'
    const button = document.createElement('button')
    const name = document.createElement('span')
    name.textContent = item.name
    const note = document.createElement('small')
    note.textContent = item.copy
      ? 'Copy'
      : new Date(item.opened).toLocaleDateString()
    button.append(name, note)
    button.title =
      item.name + (item.copy ? ' · Local snapshot' : ' · Original file')
    button.onclick = async () => {
      menu.hidden = true
      setBusy(true)
      progress('Opening ' + item.name)
      try {
        const { file, fallback } = await reopen(item)
        const loaded = await loadSet(file, item.handle, item)
        if (loaded)
          notify(
            fallback
              ? 'Original unavailable. Opened the saved copy of ' + item.name
              : 'Opened ' + file.name,
          )
      } catch (error) {
        reconnect(item, error)
      } finally {
        progress()
        setBusy(false)
      }
    }
    const remove = document.createElement('button')
    remove.className = 'forget'
    remove.title = remove.ariaLabel =
      'Remove ' + item.name + ' from recent files'
    remove.append(createElement(X))
    remove.onclick = async () => {
      try {
        await forgetFile(item.id)
        if (localStorage.getItem(lastSceneKey) === item.id)
          rememberScene('house')
        recent = recent.filter((entry) => entry.id !== item.id)
        row.remove()
        if (!recent.length) title.remove()
      } catch {
        notify('Could not remove the recent file.')
      }
    }
    row.append(button, remove)
    menu.append(row)
  }
}
popup(
  '#scene',
  ['Desert House', 'Courtyard · Blender', 'Open .blend…', 'Open GLB…'],
  () => $('#name').textContent,
  async (s) => {
    if (s === 'Desert House') {
      setBusy(true)
      await switchSet(house, s)
      setBusy(false)
      rememberScene('house')
    } else if (s === 'Courtyard · Blender') loadSet()
    else {
      pickScene(s === 'Open GLB…' ? '.glb' : '.blend', $('#file'), loadSet)
    }
  },
)
$('#file').onchange = (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (file) loadSet(file)
}
async function loadSet(file, handle, previous, restoring = false) {
  setBusy(true)
  let source
  try {
    let buffer
    if (!file || /\.blend$/i.test(file.name)) {
      progress(file ? 'Opening ' + file.name : 'Opening Courtyard')
      source = await job(
        '/api/import' + (file ? '' : '?demo=true'),
        file ?? new Blob(),
        progress,
      )
      buffer = await previewBuffer(source.url)
    } else buffer = await file.arrayBuffer()
    const manager = new T.LoadingManager()
    manager.setURLModifier((url) => {
      if (!/^(blob:|data:)/.test(url)) throw Error('External resource')
      return url
    })
    const gltf = await new GLTFLoader(manager).parseAsync(buffer, '')
    const obj = gltf.scene,
      bounds = new T.Box3().setFromObject(obj)
    const size = bounds.getSize(new T.Vector3()),
      max = Math.max(size.x, size.y, size.z)
    if (!max) throw Error('Empty')
    obj.position.sub(bounds.getCenter(new T.Vector3())).multiplyScalar(12 / max)
    obj.scale.multiplyScalar(12 / max)
    obj.traverse((o) => {
      if (o.isMesh) o.castShadow = o.receiveShadow = true
    })
    obj.updateMatrix()
    obj.modelName = file?.name ?? 'Courtyard.blend'
    obj.fingerprint = source?.key ?? (await fingerprint(buffer))
    if (source) {
      obj.sourceId = source.id
      obj.shot = source.camera
      setupSet(obj, source.camera || {})
    }
    await switchSet(
      obj,
      file?.name ?? 'Courtyard · Blender',
      source
        ? 'blend:' + source.key
        : JSON.stringify([file.name, file.size, file.lastModified]),
      !file,
    )
    if (source)
      request('/api/scenes/' + source.id + '/loaded', '{}').catch(console.warn)
    if (!file) rememberScene('courtyard')
    else if (restoring) rememberScene(previous.id)
    else {
      try {
        const id = await rememberFile(file, handle, previous)
        rememberScene(id)
        await refreshRecent()
      } catch (error) {
        rememberScene('house')
        console.warn(error)
        notify(
          'Scene opened, but browser storage could not save it to Recent files.',
        )
      }
    }
    return true
  } catch (error) {
    console.error(error)
    if (!showConnectionHelp(error)) {
      if (previous && !restoring) reconnect(previous, error)
      else notify(error.message || 'Could not load the set.')
    }
    return false
  } finally {
    if (source && subject.sourceId !== source.id) releaseScene(source.id)
    progress()
    setBusy(false)
  }
}
$('#reset').onclick = reset
document.addEventListener('fullscreenchange', () => {
  const active = !!document.fullscreenElement
  $('#expand').ariaPressed = String(active)
  $('#expand').title = active ? 'Exit fullscreen (F)' : 'Enter fullscreen (F)'
})
$('#expand').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    notify('Fullscreen is unavailable in this browser view.')
  }
}
$('#help').onclick = () => $('#shortcuts').showModal()
$('#close').onclick = () => $('#shortcuts').close()
const keys = new Set(),
  pointers = new Map()
function movementMultiplier(event) {
  return event?.shiftKey || keys.has('ShiftLeft') || keys.has('ShiftRight')
    ? 3
    : 1
}
function pitch(amount) {
  camera.rotation.x = T.MathUtils.clamp(
    camera.rotation.x + amount,
    -1.565,
    1.565,
  )
  dirty = true
}
function yaw(amount) {
  camera.rotation.y += amount
  dirty = true
}
const arrows = {
  ArrowUp: pitch,
  ArrowDown: (angle) => pitch(-angle),
  ArrowLeft: yaw,
  ArrowRight: (angle) => yaw(-angle),
}
const holdStarts = new Map()
window.onkeydown = (e) => {
  if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
    if (!$('#viewerSettings').hidden) {
      toggleViewer(false)
      $('#viewerToggle').focus()
    } else if (!menu.hidden) menu.hidden = true
    else if (!inspector.hidden) toggleSettings(false)
    else toggleSidebar(false)
  }
  if (
    document.querySelector('dialog[open]') ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey
  )
    return
  // Allow rendering immediately after choosing an option in Project.
  if (e.code === 'KeyP' && !e.target.matches('input[type=number]')) {
    e.preventDefault()
    if (!e.repeat) $('#render').click()
    return
  }
  if (e.code === 'KeyG' && !e.target.matches('input[type=number]')) {
    e.preventDefault()
    if (!e.repeat) $('#grid').click()
    return
  }
  if (e.target.matches('input[type=number], select')) return
  if (Object.hasOwn(arrows, e.code)) {
    if (e.target.matches('input')) return
    e.preventDefault()
    if (!e.repeat) {
      arrows[e.code](T.MathUtils.degToRad(0.5) * movementMultiplier(e))
      holdStarts.set(e.code, performance.now() + 160)
    }
    return
  }
  if (e.code === 'KeyV') e.preventDefault()
  keys.add(e.code)
  if (!e.repeat)
    $(
      {
        KeyI: '#adjust',
        KeyC: '#cameras',
        KeyV: '#save',
        KeyR: '#reset',
        KeyF: '#expand',
      }[e.code] || '#none',
    )?.click()
}
window.onkeyup = (e) => {
  keys.delete(e.code)
  holdStarts.delete(e.code)
}
window.onblur = () => {
  keys.clear()
  holdStarts.clear()
  pointers.clear()
}
canvas.oncontextmenu = (e) => e.preventDefault()
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, e)
}
canvas.onlostpointercapture = (e) => pointers.delete(e.pointerId)
canvas.onpointermove = (e) => {
  const last = pointers.get(e.pointerId)
  if (!last) return
  const dx = e.clientX - last.clientX,
    dy = e.clientY - last.clientY
  pointers.set(e.pointerId, e)
  const scale = (36 / lens / canvas.clientWidth) * movementMultiplier(e)
  if (pointers.size > 1 || e.buttons !== 1) {
    const other = [...pointers.values()].find((p) => p !== e)
    if (other) {
      const distance = (p) =>
        Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY)
      camera.translateZ((distance(last) - distance(e)) * scale * 10)
    }
    camera.translateX(-dx * scale * 10)
    camera.translateY(dy * scale * 10)
  } else {
    camera.rotation.y -= dx * scale
    pitch(-dy * scale)
  }
  dirty = true
}
canvas.onwheel = (e) => {
  e.preventDefault()
  // Some browsers turn Shift + vertical scroll into horizontal wheel events.
  const delta = e.deltaY || (e.shiftKey ? e.deltaX : 0)
  camera.translateZ(
    T.MathUtils.clamp(delta, -150, 150) * 0.006 * movementMultiplier(e),
  )
  dirty = true
}
let previous = performance.now()
function loop(now) {
  const multiplier = movementMultiplier()
  const step = Math.min(0.06, (now - previous) / 1000) * speed * multiplier
  for (const [code, start] of holdStarts) {
    if (
      now <= start ||
      document.querySelector('dialog[open]') ||
      document.activeElement === hour
    )
      continue
    const elapsed = Math.min(0.06, (now - Math.max(previous, start)) / 1000)
    arrows[code](T.MathUtils.degToRad(25) * elapsed * multiplier)
  }
  previous = now
  const axis = (a, b) => +keys.has('Key' + a) - keys.has('Key' + b)
  const delta = new T.Vector3(axis('D', 'A'), axis('E', 'Q'), axis('S', 'W'))
  if (delta.lengthSq() && !document.querySelector('dialog[open]')) {
    delta.normalize().multiplyScalar(step)
    camera.translateX(delta.x)
    camera.position.y += delta.y
    camera.translateZ(delta.z)
    dirty = true
  }
  if (dirty) {
    if (!$('#cameraSettings').hidden) syncCamera()
    if (!sidebar.hidden) markCurrent()
    summaries(styleName(), resolutionName())
    prefs.schedule()
    draw()
    dirty = false
  }
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)
$('#done').onclick = () => $('#result').close()
function setBusy(busy) {
  $('#render').disabled = $('#scene').disabled = busy
  $('#sceneLightNote').disabled = busy
  for (const el of document.querySelectorAll(
    '#inspector input, #inspector select, #projectFiles button, .resetSection, #ratio, #hour, #marks button, #save, .editNotes, .remove',
  ))
    el.disabled = busy
  $('#save').disabled = busy || !library.next || !$('#cameraWarning').hidden
  updateBatch()
}

function shot(view, config) {
  return shotParams(
    subject,
    view,
    aspectRatio(view.aspect),
    config,
    lightingState,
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
    JSON.stringify({ modelName: subject.modelName, frames, cameraNames }),
  )
}

// Use a separate camera so navigation and saved views stay untouched.
function capture(view, config) {
  const aspect = aspectRatio(view.aspect)
  const shot = new T.PerspectiveCamera(
    T.MathUtils.radToDeg(2 * Math.atan(18 / (view.lens * aspect))),
    aspect,
    camera.near,
    camera.far,
  )
  shot.position.fromArray(view.position)
  shot.rotation.fromArray(view.rotation)
  const [w, h] = dimensions(config.resolution, aspect)
  try {
    renderer.setSize(w, h, false)
    preview.draw(subject, shot, config)
    if (renderer.getContext().isContextLost())
      throw Error('WebGL context lost. Try a lower resolution.')
    return png()
  } finally {
    resize()
  }
}
async function batchPreviews(info) {
  const config = options()
  const views = [...library.views].sort((a, b) => a.number - b.number)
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
        if (showConnectionHelp(error) || renderer.getContext().isContextLost())
          throw Error(error.message + ' Saved ' + saved + ' PNGs to ' + output)
      }
    }
  }
  return { total, failed, output }
}
async function batchCycles(info) {
  const config = options()
  const shots = library.views.map((view) => ({
    number: view.number,
    ...shot(view, config),
  }))
  info.textContent = 'Rendering saved cameras in number order…'
  progress('Sending cameras to Blender')
  return job('/api/batch/' + subject.sourceId, JSON.stringify(shots), progress)
}

$('#batch').onclick = async () => {
  const info = $('#batchInfo')
  setBusy(true)
  try {
    const { total, failed, output } = await (options().style === 'cycles'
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
    '/api/render/' + subject.sourceId,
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
  if (['127.0.0.1', 'localhost'].includes(location.hostname)) {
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
    const json = JSON.stringify({ ...metadata, image: base + '.png' }, null, 2)
    download(new Blob([json], { type: 'application/json' }), base + '.json')
  }
  notify('Browser download · Local render folders unavailable')
}

async function png() {
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, 'image/png'),
  )
  if (!blob) throw Error('PNG encoding failed')
  return blob
}
function download(blob, filename) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

$('#render').onclick = async () => {
  const label = $('#render span')
  setBusy(true)
  label.textContent = 'Rendering…'
  try {
    const config = options()
    const view = {
      position: camera.position.toArray(),
      rotation: camera.rotation.toArray(),
      lens,
      aspect: aspectLabel(),
    }
    const saved = currentCamera()
    const params = shot(saved ?? view, config)
    if (config.style === 'cycles') return await renderCycles(params)
    await savePreview(await capture(view, config), params, config.style)
  } catch (error) {
    if (!showConnectionHelp(error)) notify(error.message)
  } finally {
    progress()
    setBusy(false)
    label.textContent = 'Render ' + resolutionName()
  }
}

projectFiles({
  prefs,
  setBusy,
  download,
  notify,
  current: () => ({ subject, sceneKey, library }),
  restored(data) {
    displayLibrary(data)
    changes?.postMessage(sceneKey)
  },
})
resumeScene().then(prefs.saveViewer)
