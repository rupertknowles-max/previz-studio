const $ = (s) => document.querySelector(s)
const sections = [...document.querySelectorAll('.adjustSection')]
const controls = [
  ...document.querySelectorAll(
    '#inspector select, #inspector input:not([type=number]), #hour',
  ),
]
const value = (el) => (el.type === 'checkbox' ? el.checked : el.value)
const defaults = Object.fromEntries(controls.map((el) => [el.id, value(el)]))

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

export function preferences({
  refresh,
  resetCamera,
  getPose,
  restorePose,
  warn,
}) {
  const layoutKey = 'stillframe.adjust.layout.v1'
  const layout = read(layoutKey)
  let key,
    timer,
    warned = false
  function write(name, data) {
    try {
      localStorage.setItem(name, JSON.stringify(data))
    } catch {
      if (!warned) warn('Settings could not be saved in this browser.')
      warned = true
    }
  }
  function save() {
    clearTimeout(timer)
    if (!key) return
    write(key, {
      fields: Object.fromEntries(controls.map((el) => [el.id, value(el)])),
      pose: getPose(),
    })
  }
  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(save, 300)
  }
  function saveLayout() {
    write(
      layoutKey,
      Object.fromEntries(
        sections.map((s) => [s.id, s.querySelector('details').open]),
      ),
    )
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
    section.querySelector('.resetSection').onclick = () => {
      if (section.id === 'cameraSettings') resetCamera()
      else
        for (const el of controls) {
          if (
            section.contains(el) ||
            (section.id === 'lightSettings' && el.id === 'hour')
          )
            restore(el, defaults[el.id])
        }
      refresh()
      save()
    }
  }
  function load(id, sceneDefaults) {
    key = 'stillframe.adjust.v1:' + id
    Object.assign(defaults, sceneDefaults)
    const { fields, pose } = read(key)
    for (const el of controls) {
      restore(el, defaults[el.id])
      if (fields && Object.hasOwn(fields, el.id)) restore(el, fields[el.id])
    }
    restorePose(pose)
    refresh()
  }
  return { load, save, schedule }
}

export function summaries(lens, aspect, style, resolution) {
  const text = (id, label) => {
    const el = $('#' + id + ' summary small')
    if (el.textContent !== label) el.textContent = label
  }
  text('renderOptions', style + ' · ' + resolution)
  text('cameraSettings', lens + ' mm · ' + aspect)
  text(
    'lightSettings',
    $('#lightingMode').value === 'original'
      ? 'Blender scene'
      : $('output').value,
  )
  text('look', 'AgX · ' + $('#exposure').value + ' EV')
  text(
    'composition',
    $('#guide').value !== 'off'
      ? $('#guide').selectedOptions[0].text
      : $('#mask').value !== '0'
        ? $('#mask').selectedOptions[0].text
        : $('#safe').checked
          ? 'Safe areas'
          : 'No guides',
  )
}
