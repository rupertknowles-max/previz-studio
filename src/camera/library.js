import * as T from 'three'
import { $, menu, notify } from '../ui/dom.js'
import { cameraLibrary, CameraConflict } from './storage.js'
import { defaultName } from '../rendering/metadata.js'
import { nameLimit } from '../state.js'
import { createElement, StickyNote, Trash2 } from 'lucide'
export function cameraPanel(
  state,
  { canvas, draw, setFraming, toggleSidebar, resolutionName, prefs },
) {
  const { camera } = state
  const list = $('#list')
  const changes =
    typeof BroadcastChannel === 'function'
      ? new BroadcastChannel('previz.cameras')
      : null

  function displayLibrary(data) {
    const unchanged =
      state.library.next === data.next &&
      state.library.views.length === data.views.length &&
      state.library.views.every(
        (view, i) =>
          view.id === data.views[i].id &&
          view.revision === data.views[i].revision,
      )
    state.library = data
    // Older session preferences selected the camera by its sequence number.
    if (typeof state.selectedCamera === 'number')
      state.selectedCamera = state.library.views.find(
        (v) => v.number === state.selectedCamera,
      )?.id
    $('#cameraWarning').hidden = true
    $('#save').disabled = $('#scene').disabled
    if (unchanged) {
      $('#empty').hidden = state.library.views.length > 0
      markCurrent()
    } else showViews()
  }

  async function refreshLibrary() {
    const scene = state.sceneKey
    if (!scene) return
    try {
      const data = await cameraLibrary(scene)
      if (scene === state.sceneKey) displayLibrary(data)
    } catch (error) {
      if (scene !== state.sceneKey) return
      console.error(error)
      $('#cameraWarning').hidden = false
      $('#save').disabled = true
      $('#empty').hidden = true
      notify('Could not load saved cameras. Open Cameras to retry.')
    }
  }

  function openLibrary(id) {
    state.sceneKey = id
    state.library = { views: [] }
    showViews()
    return refreshLibrary()
  }
  $('#retryCameras').onclick = refreshLibrary
  if (changes)
    changes.onmessage = ({ data }) => {
      if (data === state.sceneKey) refreshLibrary()
    }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshLibrary()
  })

  async function commitCamera(dialog, type, view) {
    const form = dialog.querySelector('form')
    const message = form.querySelector('.cameraError')
    const scene = state.sceneKey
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
    if (result.saved) state.selectedCamera = result.saved.id
    if (type === 'delete' && state.selectedCamera === view.id)
      state.selectedCamera = undefined
    displayLibrary(result)
    if (type !== 'edit') prefs.save()
    dialog.close()
    changes?.postMessage(scene)
    if (type === 'create') {
      list.scrollTop = 0
      toggleSidebar(true)
    }
  }
  function thumbnail() {
    const thumb = document.createElement('canvas')
    thumb.width = 192
    thumb.height = 120
    const w = Math.min(192, 120 * state.ratio),
      h = w / state.ratio
    // Read WebGL immediately, before the browser clears its drawing buffer.
    draw()
    thumb.getContext('2d').drawImage(canvas, (192 - w) / 2, (120 - h) / 2, w, h)
    return thumb.toDataURL('image/jpeg', 0.8)
  }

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
        number: state.library.next,
        ...state.view(),
        image: thumbnail(),
      },
      true,
    )
  }

  function confirmDelete(view, name) {
    deletion.querySelector('.cameraError').textContent = ''
    $('#deleteMessage').textContent =
      'Delete “' + name + '” and its notes? Exported images will be kept.'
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
      if (v.lens !== state.lens || v.aspect !== state.aspect) return false
      if (
        v.position.some(
          (x, i) => Math.abs(camera.position.getComponent(i) - x) >= 1e-9,
        )
      )
        return false
      savedOrientation.setFromEuler(savedAngles.fromArray(v.rotation))
      return 1 - Math.abs(camera.quaternion.dot(savedOrientation)) < 1e-12
    }
    const selected = state.library.views.find(
      (v) => v.id === state.selectedCamera,
    )
    if (selected && matches(selected)) return selected
    return state.library.views.find(matches)
  }
  function markCurrent() {
    const current = currentCamera()
    for (const [i, v] of state.library.views.entries()) {
      const match = v === current
      const button = list.children[i].firstElementChild
      if (button.ariaCurrent !== String(match))
        button.ariaCurrent = String(match)
    }
  }
  function updateBatch() {
    const count = state.library.views.length
    $('#batch').disabled = !count || $('#render').disabled
    $('#batch').textContent =
      'Render all · ' + resolutionName() + ' (' + count + ')'
  }
  function showViews() {
    updateBatch()
    list.replaceChildren()
    $('#empty').hidden = state.library.views.length > 0
    for (const view of state.library.views) {
      const row = $('#shot').content.firstElementChild.cloneNode(true)
      const name = view.name || defaultName(view.number)
      row.querySelector('img').src = view.image
      row.querySelector('.cameraName').textContent = name
      row.querySelector('.recall').title = name
      row.querySelector('small').textContent =
        view.lens + ' mm · ' + view.aspect
      const edit = row.querySelector('.editNotes')
      edit.append(createElement(StickyNote))
      edit.classList.toggle('hasNotes', Boolean(view.notes?.trim()))
      edit.ariaLabel = edit.title = 'Edit name and notes for ' + name
      edit.disabled = $('#scene').disabled
      edit.onclick = () => editCamera(view)
      row.querySelector('.recall').onclick = () => {
        state.selectedCamera = view.id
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

  function restored(data) {
    displayLibrary(data)
    changes?.postMessage(state.sceneKey)
  }
  return { restored, openLibrary, markCurrent, currentCamera, updateBatch }
}
