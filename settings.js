import { MathUtils } from 'three'

const $ = (s) => document.querySelector(s)
const positionInputs = ['#posX', '#posY', '#posZ', '#yaw', '#pitch'].map($)
const readout = $('#cameraReadout')
const readings = readout.querySelectorAll('strong')

// Display the source coordinates in Blender's Z-up convention, before preview normalization.
export function cameraControls(camera, getSet, redraw) {
  function read() {
    const p = getSet().worldToLocal(camera.position.clone())
    return [
      p.x,
      -p.z,
      p.y,
      MathUtils.radToDeg(camera.rotation.y),
      MathUtils.radToDeg(camera.rotation.x),
    ]
  }
  function sync() {
    const values = read()
    positionInputs.forEach((el, i) => {
      const formatted = values[i].toFixed(3)
      if (document.activeElement !== el) el.value = String(+formatted)
      if (!readout.hidden) {
        const text = formatted + (i >= 3 ? '°' : '')
        if (readings[i].textContent !== text) readings[i].textContent = text
      }
    })
  }
  positionInputs.forEach((el, i) => {
    el.oninput = () => {
      const value = el.valueAsNumber
      if (!Number.isFinite(value)) return
      if (i < 3) {
        const coords = read()
        coords[i] = value
        getSet().localToWorld(
          camera.position.set(coords[0], coords[2], -coords[1]),
        )
      } else if (i === 3) camera.rotation.y = MathUtils.degToRad(value)
      else
        camera.rotation.x = MathUtils.clamp(
          MathUtils.degToRad(value),
          -1.565,
          1.565,
        )
      redraw()
    }
    // A short click still focuses the field for direct entry.
    let drag
    el.onpointerdown = (event) => {
      if (!event.isPrimary || event.button !== 0) return
      el.setPointerCapture(event.pointerId)
      drag = { id: event.pointerId, x: event.clientX, value: read()[i] }
    }
    el.onpointermove = (event) => {
      if (event.pointerId !== drag?.id) return
      const dx = event.clientX - drag.x
      if (!drag.active && Math.abs(dx) < 4) return
      drag.active = true
      const next = drag.value + (dx * Number(el.step)) / 5
      el.value = String(
        +MathUtils.clamp(
          next,
          el.min ? +el.min : -Infinity,
          el.max ? +el.max : Infinity,
        ).toFixed(3),
      )
      el.oninput()
    }
    el.onlostpointercapture = () => {
      if (drag?.active) el.blur()
      drag = null
    }
    el.onblur = sync
    el.onkeydown = (e) => {
      if (e.key === 'Enter') el.blur()
    }
  })
  return sync
}

export function environment() {
  const [rotation, clouds, intensity] = ['sunTurn', 'cover', 'power'].map(
    (id) => {
      const value = +$('#' + id).value
      $('label[for="' + id + '"] span').textContent =
        value + (id === 'sunTurn' ? '°' : '%')
      return value
    },
  )
  return { rotation, cover: clouds / 100, power: intensity / 100 }
}

const guide = $('#guide'),
  mask = $('#mask')
let lastGuide = 'thirds'
function gridLines(offset) {
  const lines = offset === 50 ? [50] : [offset, 100 - offset]
  return lines.map((v) => 'M' + v + ' 0V100 M0 ' + v + 'H100').join(' ')
}
const layouts = {
  off: '',
  thirds: gridLines(100 / 3),
  gold: gridLines(38.1966),
  center: gridLines(50),
  diagonal: 'M0 0L100 100M100 0L0 100',
}
export function overlays(ratio) {
  const target = +mask.value || ratio
  const x = 50 * Math.max(0, 1 - target / ratio),
    y = 50 * Math.max(0, 1 - ratio / target)
  $('#matte').style.inset = y + '% ' + x + '%'
  $('#lines').setAttribute('d', layouts[guide.value])
  $('#safeLines').setAttribute(
    'd',
    $('#safe').checked ? 'M5 5H95V95H5Z M10 10H90V90H10Z' : '',
  )
  $('#corners').hidden = $('#cross').hidden = !$('#finder').checked
  readout.hidden = !$('#showPosition').checked
  const positionToggle = $('#positionToggle')
  positionToggle.ariaPressed = String(!readout.hidden)
  positionToggle.title = readout.hidden
    ? 'Show camera position'
    : 'Hide camera position'
  const on = guide.value !== 'off'
  if (on) lastGuide = guide.value
  $('#grid').ariaPressed = String(on)
  $('#grid').title =
    'Toggle ' + guide.options[guide.selectedIndex].text + ' (G)'
  if (!on) $('#grid').title = 'Show composition guide (G)'
  $('#grid').ariaLabel = $('#grid').title
}
export function setupSettings(updateLight, updateGuides) {
  const sliders = document.querySelectorAll('#sunSettings input[type=range]')
  for (const el of sliders) el.oninput = updateLight
  for (const el of [mask, guide, $('#safe'), $('#finder'), $('#showPosition')])
    el.onchange = updateGuides
  $('#positionToggle').onclick = () => {
    $('#showPosition').checked = !$('#showPosition').checked
    updateGuides()
  }
  $('#grid').onclick = () => {
    guide.value = guide.value === 'off' ? lastGuide : 'off'
    updateGuides()
  }
}
