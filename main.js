import './style.css'
import { lite, action } from './src/edition.js'
import { createStudio, enableAllPreviews } from './src/state.js'
import {
  $,
  menu,
  notify,
  download,
  inspector,
  sidebar,
  panelKey,
} from './src/ui/dom.js'
import { framingControls } from './src/ui/toolbar.js'
import { preferences, summaries, syncSettings } from './src/ui/preferences.js'
import {
  updateLightLabels,
  overlays,
  setupSettings,
} from './src/ui/settings.js'
import { projectFiles } from './src/projects/projects.js'
import { sceneLoader } from './src/scene/loader.js'
import { lighting } from './src/scene/sky.js'
import { buildSet } from './src/scene/house.js'
import { cameraPanel } from './src/camera/library.js'
import { cameraControls } from './src/camera/inputs.js'
import { navigation } from './src/camera/navigation.js'
import { aspectRatio, verticalFov } from './src/camera/projection.js'
import { createPreview } from './src/rendering/preview.js'
import { renderControls } from './src/rendering/export.js'
import * as T from 'three'
import {
  createIcons,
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
} from 'lucide'
if (lite) {
  $('#file').accept = '.glb'
  $('#style option[value=cycles]').remove()
  $('#lightingMode option[value=original]').remove()
  $('#saveMetadata').checked = false
  $('#saveMetadata').closest('label').title =
    'Download camera settings and notes in a matching JSON file'
}

const canvas = $('canvas'),
  frame = $('#frame'),
  hour = $('#hour')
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

const state = createStudio(camera, house)
const preview = createPreview(renderer, scene)
syncSettings(state)
function styleName() {
  return $('#style').selectedOptions[0].text
}
function resolutionName() {
  return $('#resolution').selectedOptions[0].text.split(' ')[0]
}
function updateOptions() {
  const blender = !!state.subject.sourceId
  if (!blender) $('#lightingMode').value = 'studio'
  if (!lite) {
    $('#style option[value=cycles]').disabled = !blender
    $('#lightingMode option[value=original]').disabled = !blender
  }
  $('#blendHelp').hidden = lite || blender
  if (!blender && $('#style').value === 'cycles') $('#style').value = 'viewport'
  syncSettings(state)
  const { style, original, exposure, contrast, range, all } = state.config
  const cycles = style === 'cycles'
  $('#render span').textContent = action + ' ' + resolutionName()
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
  const sceneLights = !!state.subject.sourceId && original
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
  state.dirty = true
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
  preview.draw(state.subject, camera, state.config)
}

const syncCamera = cameraControls(
  camera,
  () => state.subject,
  () => {
    state.dirty = true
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
  overlays(state)
  state.dirty = true
})
function resize() {
  overlays(state)
  const { clientWidth: w, clientHeight: h } = $('main')
  const width = Math.min(w, h * state.ratio),
    height = width / state.ratio
  frame.style.width = width + 'px'
  frame.style.height = height + 'px'
  const scale = Math.min(devicePixelRatio, 2, 2560 / Math.max(width, height))
  renderer.setSize(width * scale, height * scale, false)
  updateProjection()
}
function updateProjection() {
  camera.aspect = state.ratio
  camera.fov = verticalFov(state.lens, state.ratio)
  camera.updateProjectionMatrix()
  state.dirty = true
}
new ResizeObserver(resize).observe($('main'))
function updateTime() {
  syncSettings(state)
  updateLightLabels(state.fields)
  $('output').value = state.timeOfDay
  state.lightingState = light(+state.fields.hour / 60, state.environment)
  state.dirty = true
}
hour.oninput = updateTime
function reset() {
  if (state.subject.shot?.position) {
    camera.position
      .fromArray(state.subject.shot.position)
      .applyMatrix4(state.subject.matrix)
    camera.quaternion.fromArray(state.subject.shot.rotation)
  } else if (state.subject === house) {
    camera.position.set(13, 3, 26)
    camera.lookAt(-2, 2.15, 0)
  } else {
    const bounds = new T.Box3().setFromObject(state.subject),
      center = bounds.getCenter(new T.Vector3())
    const dist =
      (bounds.getSize(new T.Vector3()).length() * 0.56) /
      Math.sin(
        Math.min((camera.fov * Math.PI) / 360, Math.atan(18 / state.lens)),
      )
    camera.position
      .copy(center)
      .addScaledVector(new T.Vector3(0.4, 0.23, 1).normalize(), dist)
    camera.lookAt(center)
  }
  state.dirty = true
}
resize()
reset()
updateTime()
framingControls(state, setFraming)
function setFraming(mm, aspect) {
  const previousRatio = state.ratio
  state.aspect = aspect
  state.lens = mm
  $('#lens span').textContent = state.lens + ' mm'
  $('#ratio span').textContent = $('#ratio').value = aspect
  if (previousRatio === state.ratio) return updateProjection()
  resize()
}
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
const prefs = preferences({
  refresh() {
    setFraming(state.lens, state.aspect)
    updateTime()
    updateOptions()
    overlays(state)
  },
  state,
  restorePose(pose) {
    state.selectedCamera = pose?.selectedCamera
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

const { restored, openLibrary, markCurrent, currentCamera, updateBatch } =
  cameraPanel(state, {
    canvas,
    draw,
    setFraming,
    toggleSidebar,
    resolutionName,
    prefs,
  })
const move = navigation(state, {
  canvas,
  hour,
  toggleViewer,
  toggleSettings,
  toggleSidebar,
})
function loop(now) {
  move(now)
  if (state.dirty) {
    if (!$('#cameraSettings').hidden) syncCamera()
    if (!sidebar.hidden) markCurrent()
    summaries(styleName(), resolutionName())
    prefs.schedule()
    draw()
    state.dirty = false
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
  $('#save').disabled =
    busy || !state.library.next || !$('#cameraWarning').hidden
  updateBatch()
}

const resumeScene = sceneLoader(state, {
  scene,
  house,
  preview,
  prefs,
  setBusy,
  toggleSettings,
  toggleSidebar,
  openLibrary,
})
renderControls(state, {
  renderer,
  preview,
  canvas,
  resize,
  setBusy,
  resolutionName,
  currentCamera,
})
projectFiles({
  prefs,
  setBusy,
  download,
  notify,
  current: () => ({
    subject: state.subject,
    library: state.library,
    sceneKey: state.sceneKey,
  }),
  restored,
})
resumeScene().then(prefs.saveViewer)
