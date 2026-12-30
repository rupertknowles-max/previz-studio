import { lite, liteBlender } from '../edition.js'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createElement, X } from 'lucide'
import { fingerprint } from '../rendering/metadata.js'
import { setupSet } from '../rendering/preview.js'
import {
  request,
  job,
  previewBuffer,
  showConnectionHelp,
  convertBlend,
} from '../bridge.js'
import { $, menu, notify, progress, inspector, panelKey } from '../ui/dom.js'
import { popup } from '../ui/toolbar.js'
import {
  resumeFile,
  recentFiles,
  rememberFile,
  forgetFile,
  pickScene,
  reopen,
} from '../projects/recent.js'

export function sceneLoader(
  state,
  {
    scene,
    house,
    preview,
    prefs,
    setBusy,
    toggleSettings,
    toggleSidebar,
    openLibrary,
  },
) {
  function sceneDefaults(id, demo = false) {
    const lights = !!state.subject.shot?.lights?.length
    prefs.load(id, {
      resolution: state.subject.sourceId ? '1920' : '3840',
      depthRange: state.subject === house ? '60' : '12',
      lightingMode: 'studio',
      exposure: lights ? '-1' : '0',
      hour: demo ? '840' : '1050',
    })
    inspector.scrollTop = 0
  }
  sceneDefaults('house')
  function releaseScene(id) {
    if (!lite && id)
      request('/api/scenes/' + id + '/release', '{}', true).catch(console.warn)
  }
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) releaseScene(state.subject.sourceId)
  })

  function switchSet(obj, name, id = 'house', demo = false) {
    const old = state.subject
    prefs.save()
    const sky = scene.getObjectByName('Desert sky')
    sky.visible = obj === house || !!obj.shot
    sky.material.uniforms.desert.value = obj === house
    scene.background = sky.visible ? null : new T.Color(0x282a30)
    scene.remove(state.subject)
    scene.add(obj)
    state.subject = obj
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
  const canOpenBlend = !lite || liteBlender
  let recent = []
  async function refreshRecent() {
    const files = await recentFiles()
    recent = canOpenBlend ? files : files.filter((item) => /\.glb$/i.test(item.name))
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
      if (!lite && last === 'courtyard') return await loadSet()
      // Before session restore was added, only the recent list was recorded.
      const item = last ? recent.find((entry) => entry.id === last) : recent[0]
      if (!item) return
      progress('Restoring ' + item.name)
      const file = await resumeFile(item)
      await loadSet(file, item.handle, item, true)
    } catch (error) {
      notify(
        error.message || 'Choose your model from Recent files to reopen it.',
      )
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
    [
      'Desert House',
      ...(!lite ? ['Courtyard · Blender'] : []),
      ...(canOpenBlend ? ['Open .blend…'] : []),
      'Open GLB…',
    ],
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
    appendRecent,
  )
  $('#file').onchange = (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (file) loadSet(file)
  }
  async function loadSet(file, handle, previous, restoring = false) {
    const blend = /\.blend$/i.test(file?.name)
    if (lite && !(liteBlender && blend) && !/\.glb$/i.test(file?.name)) {
      notify('Choose a self-contained .glb file for PreViz Studio Lite.')
      return false
    }
    setBusy(true)
    let source
    try {
      let buffer
      if (liteBlender && blend) {
        progress('Opening ' + file.name + ' in Blender…')
        const result = await convertBlend(file)
        source = result.source
        buffer = result.buffer
      } else if (!lite && (!file || blend)) {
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
      obj.position
        .sub(bounds.getCenter(new T.Vector3()))
        .multiplyScalar(12 / max)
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
      if (source?.id)
        request('/api/scenes/' + source.id + '/loaded', '{}').catch(
          console.warn,
        )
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
        if (!(liteBlender && blend) && previous && !restoring) reconnect(previous, error)
        else notify(error.message || 'Could not load the set.')
      }
      return false
    } finally {
      if (source && state.subject.sourceId !== source.id)
        releaseScene(source.id)
      progress()
      setBusy(false)
    }
  }

  return resumeScene
}
