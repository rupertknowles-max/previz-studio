import { MathUtils } from 'three'
import { defaultName } from '../rendering/metadata.js'

let connection
function database() {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open('previz.cameras', 1)
      request.onupgradeneeded = () => {
        const db = request.result
        db.createObjectStore('sequences')
        db.createObjectStore('views', {
          keyPath: ['scene', 'number'],
        }).createIndex('scene', 'scene')
      }
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = db.onclose = () => {
          db.close()
          connection = undefined
        }
        resolve(db)
      }
      request.onerror = () => reject(request.error)
    }).catch((error) => {
      connection = undefined
      throw error
    })
  }
  return connection
}

export class CameraConflict extends Error {}

function migrate(scene, views, raw) {
  if (raw === null) return 1
  const library = JSON.parse(raw)
  let next = library.next
  if (!Number.isSafeInteger(next) || next < 1 || !Array.isArray(library.views))
    throw Error('Invalid camera library')
  for (const view of library.views) {
    if (
      !Number.isSafeInteger(view.number) ||
      view.number < 1 ||
      !Array.isArray(view.position) ||
      view.position.length !== 3 ||
      !view.position.every(Number.isFinite) ||
      !Array.isArray(view.rotation) ||
      !view.rotation.slice(0, 3).every(Number.isFinite) ||
      view.rotation.length < 3 ||
      !Number.isFinite(view.lens) ||
      typeof view.aspect !== 'string' ||
      (view.notes != null && typeof view.notes !== 'string')
    )
      throw Error('Invalid saved camera')
    views.add({ ...view, scene, id: MathUtils.generateUUID(), revision: 1 })
    next = Math.max(next, view.number + 1)
  }
  return next
}

// Allocation, conflict checks and the write share one transaction across tabs.
// Only read the legacy library on first use, and release it after commit.
export async function cameraLibrary(scene, change) {
  const db = await database()
  const legacyKey = 'stillframe.cameras.v1:' + scene
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['sequences', 'views'], 'readwrite', {
      durability: 'strict',
    })
    const sequences = tx.objectStore('sequences')
    const views = tx.objectStore('views')
    let legacy, next, saved, snapshot, failure
    tx.onabort = () =>
      reject(failure || tx.error || Error('Camera save aborted'))
    tx.oncomplete = () => {
      if (legacy) {
        try {
          if (localStorage.getItem(legacyKey) === legacy)
            localStorage.removeItem(legacyKey)
        } catch {
          // The committed IndexedDB copy is authoritative.
        }
      }
      resolve({ next, views: snapshot.result.reverse(), saved })
    }
    const sequence = sequences.get(scene)
    sequence.onsuccess = () => {
      try {
        next = sequence.result
        if (next === undefined) {
          legacy = localStorage.getItem(legacyKey)
          next = migrate(scene, views, legacy)
        }
        if (change?.type === 'restore') {
          const read = views.index('scene').getAll(scene)
          read.onsuccess = () => {
            const old = read.result.reverse()
            const { expected, replacement } = change
            if (
              next !== expected.next ||
              old.length !== expected.views.length ||
              old.some(
                (v, i) =>
                  v.id !== expected.views[i].id ||
                  v.revision !== expected.views[i].revision,
              )
            ) {
              failure = new CameraConflict(
                'Cameras changed in another tab. Review the current views and try again.',
              )
              tx.abort()
              return
            }
            for (const view of old) views.delete([scene, view.number])
            for (const view of replacement.views)
              views.add({ ...view, scene, revision: Date.now() })
            next = replacement.next
            sequences.put(next, scene)
            snapshot = views.index('scene').getAll(scene)
          }
          return
        }
        if (change?.type === 'create') {
          const number = next++
          saved = {
            ...change.view,
            scene,
            number,
            id: MathUtils.generateUUID(),
            revision: 1,
            name: change.view.name || defaultName(number),
          }
          views.add(saved)
        } else if (change) {
          const { view, type } = change
          const key = [scene, view.number]
          const read = views.get(key)
          read.onsuccess = () => {
            const current = read.result
            if (current?.id !== view.id || current.revision !== view.revision) {
              failure = new CameraConflict(
                'This camera changed or was deleted in another tab. Close this dialog and reopen the latest view.',
              )
              tx.abort()
              return
            }
            if (type === 'delete') views.delete(key)
            else views.put({ ...view, revision: current.revision + 1 })
            snapshot = views.index('scene').getAll(scene)
          }
        }
        if (sequence.result !== next) sequences.put(next, scene)
        if (!change || saved) snapshot = views.index('scene').getAll(scene)
      } catch (error) {
        failure = error
        tx.abort()
      }
    }
  })
}
