import { MathUtils } from 'three'

const $ = (s) => document.querySelector(s)
const positionInputs = ['#posX', '#posY', '#posZ', '#yaw', '#pitch'].map($)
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
