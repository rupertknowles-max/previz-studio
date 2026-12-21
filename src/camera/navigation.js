import * as T from 'three'
import { $, menu, inspector } from '../ui/dom.js'
export function navigation(
  state,
  { canvas, hour, toggleViewer, toggleSettings, toggleSidebar },
) {
  const { camera } = state
  const speed = 4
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
    state.dirty = true
  }
  function yaw(amount) {
    camera.rotation.y += amount
    state.dirty = true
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
    const scale = (36 / state.lens / canvas.clientWidth) * movementMultiplier(e)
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
    state.dirty = true
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    // Some browsers turn Shift + vertical scroll into horizontal wheel events.
    const delta = e.deltaY || (e.shiftKey ? e.deltaX : 0)
    camera.translateZ(
      T.MathUtils.clamp(delta, -150, 150) * 0.006 * movementMultiplier(e),
    )
    state.dirty = true
  }
  let previous = performance.now()
  return function move(now) {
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
      state.dirty = true
    }
  }
}
