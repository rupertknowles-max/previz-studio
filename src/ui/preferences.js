const $ = (s) => document.querySelector(s)
const sections = [...document.querySelectorAll('.adjustSection')]
const controls = [
  ...document.querySelectorAll(
    '#inspector select, #inspector input:not([type=number]), #hour',
  ),
]
const viewerControls = [
  ...document.querySelectorAll('#viewerSettings select, #viewerSettings input'),
]
const value = (el) => (el.type === 'checkbox' ? el.checked : el.value)

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || {}
  } catch {
    return {}
  }
}
function restore(el, saved) {
  if (el.type === 'checkbox') el.checked = saved === true
  else if (el.tagName === 'SELECT') {
    if ([...el.options].some((o) => o.value === saved)) el.value = saved
  } else if (Number.isFinite(Number(saved))) el.value = saved
}

// Read controls at the UI boundary. Renderers and project files share these values.
export function syncSettings(state) {
  state.fields = Object.fromEntries(controls.map((el) => [el.id, value(el)]))
  state.viewer = {
    enabled: !$('#matte').hidden,
    ...Object.fromEntries(viewerControls.map((el) => [el.id, value(el)])),
  }
}

export function preferences({ state, refresh, restorePose, warn }) {
  const defaults = Object.fromEntries(
    [...controls, ...viewerControls].map((el) => [el.id, value(el)]),
  )
  const layoutKey = 'stillframe.adjust.layout.v1'
  const layout = read(layoutKey)
  let key,
    timer,
    warned = false
  // An idle tab closing must not overwrite a newer selection from another tab.
  let lastPoseSettings
  function write(name, data) {
    try {
      const serialized = JSON.stringify(data)
      if (name === key && lastPoseSettings === serialized) return
      localStorage.setItem(name, serialized)
      if (name === key) lastPoseSettings = serialized
    } catch {
      if (!warned) warn('Settings could not be saved in this browser.')
      warned = true
    }
  }
  const viewerKey = 'previz.viewer.v1'
  const strip = $('#cameraSettings')
  function showCamera(open) {
    strip.hidden = !open
    $('#positionToggle').ariaExpanded = String(open)
  }
  showCamera(layout.cameraStrip === true)
  $('#positionToggle').onclick = () => {
    showCamera(strip.hidden)
    saveLayout()
  }
  function viewerSnapshot() {
    syncSettings(state)
    return state.viewer
  }
  function saveViewer() {
    write(viewerKey, viewerSnapshot())
  }
  $('#resetViewer').onclick = () => {
    $('#matte').hidden = false
    for (const el of viewerControls) restore(el, defaults[el.id])
    saveViewer()
    refresh()
  }
  function snapshot() {
    syncSettings(state)
    return { fields: state.fields, pose: state.pose() }
  }
  function save() {
    clearTimeout(timer)
    if (key) write(key, snapshot())
  }
  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(save, 300)
  }
  function saveLayout() {
    write(layoutKey, {
      cameraStrip: !strip.hidden,
      ...Object.fromEntries(
        sections.map((s) => [s.id, s.querySelector('details').open]),
      ),
    })
  }
  window.addEventListener('pagehide', () => {
    saveLayout()
    save()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) save()
  })
  for (const section of sections) {
    const details = section.querySelector('details')
    if (typeof layout[section.id] === 'boolean')
      details.open = layout[section.id]
    details.ontoggle = saveLayout
    const reset = section.querySelector('.resetSection')
    if (!reset) continue
    reset.onclick = () => {
      for (const el of controls) {
        if (section.contains(el)) restore(el, defaults[el.id])
      }
      refresh()
      save()
    }
  }
  function load(id, sceneDefaults) {
    key = 'stillframe.adjust.v1:' + id
    lastPoseSettings = undefined
    Object.assign(defaults, sceneDefaults)
    const { fields, pose } = read(key)
    for (const el of controls) {
      restore(el, defaults[el.id])
      if (fields && Object.hasOwn(fields, el.id)) restore(el, fields[el.id])
    }
    // Migrate the restored scene’s overlays when no shared preferences exist yet.
    const viewer = read(viewerKey)
    $('#matte').hidden = viewer.enabled === false
    for (const el of viewerControls)
      restore(el, viewer[el.id] ?? fields?.[el.id] ?? defaults[el.id])
    restorePose(pose)
    refresh()
  }
  function applyProject({ fields, pose, viewer }) {
    for (const el of controls) restore(el, fields[el.id] ?? defaults[el.id])
    $('#matte').hidden = viewer.enabled === false
    for (const el of viewerControls)
      restore(el, viewer[el.id] ?? defaults[el.id])
    restorePose(pose)
    refresh()
    saveViewer()
    save()
  }
  const project = () => ({ ...snapshot(), viewer: viewerSnapshot() })
  return { load, save, schedule, saveViewer, project, applyProject }
}

export function summaries(style, resolution) {
  const text = (id, label) => {
    const el = $('#' + id + ' summary small')
    if (el.textContent !== label) el.textContent = label
  }
  text('renderOptions', style + ' · ' + resolution)
  text(
    'lightSettings',
    $('#lightingMode').value === 'original'
      ? 'Blender scene'
      : $('output').value,
  )
  text('look', 'AgX · ' + $('#exposure').value + ' EV')
}
