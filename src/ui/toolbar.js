import { $, menu } from './dom.js'
import * as T from 'three'
export function popup(id, items, current, select, append) {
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
    append?.()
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

export function framingControls(state, setFraming) {
  const aspectLabel = () => state.aspect
  popup(
    '#lens',
    [14, 18, 24, 28, 35, 50, 65, 85, 100, 135].map((n) => n + ' mm'),
    () => state.lens + ' mm',
    (s) => setFraming(parseInt(s), state.aspect),
  )
  const aspects = [
    '2.39:1',
    '2:1',
    '1.85:1',
    '16:9',
    '3:2',
    '4:3',
    '1:1',
    '9:16',
  ]
  popup('#ratio', aspects, aspectLabel, (aspect) =>
    setFraming(state.lens, aspect),
  )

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
    () => state.lens,
    (start, distance) => {
      const mm = T.MathUtils.clamp(start + Math.round(distance / 2), 14, 135)
      if (mm !== state.lens) setFraming(mm, state.aspect)
    },
  )
  scrubPresets(
    $('#ratio'),
    () => aspects.indexOf(state.aspect),
    (start, distance) => {
      // The menu runs widest to narrowest. Dragging right or up widens the frame.
      const index = T.MathUtils.clamp(
        start - Math.round(distance / 18),
        0,
        aspects.length - 1,
      )
      if (aspects[index] !== state.aspect)
        setFraming(state.lens, aspects[index])
    },
  )
}
